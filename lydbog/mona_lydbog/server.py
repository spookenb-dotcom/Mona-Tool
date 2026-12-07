"""Lille lokal server, så scanneren kan lave lydbog med ét tryk.

    python -m mona_lydbog --server            # kun denne pc (http://localhost:8765)
    python -m mona_lydbog --server --lan      # også mobiler på samme wifi

Scanneren (web-appen) sender EPUB'en hertil, serveren laver MP3 + M4B med
mona_lydbog og scanneren henter filerne igen. Serveren kan også servere selve
scanneren på /, så alt kører fra samme adresse (og kameraet virker på localhost).

API (alt JSON undtagen filer):
  GET  /api/status                    -> {"app": "mona-lydbog", "version", "ffmpeg", "motorer", "mappe"}
  POST /api/lydbog?koen=&tempo=&motor=&format=&kapitler=   krop = EPUB-bytes  -> {"id"}
  GET  /api/job/<id>                  -> {"tilstand": "venter|kører|færdig|fejl", "pct", "besked", "filer", "mappe"}
  GET  /api/job/<id>/fil/<nr>         -> filen (M4B eller ZIP med MP3)
  POST /api/job/<id>/aabn             -> åbner mappen i Stifinder (kun fra denne pc)
"""
from __future__ import annotations
import json
import mimetypes
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import uuid
import webbrowser
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

from . import __version__
from .builder import build_audiobook, _safe
from .engines import ENGINES, make_engine
from .readers import read_book

DEFAULT_PORT = 8765
MAX_UPLOAD = 300 * 1024 * 1024
# Sider der må kalde serveren fra en anden adresse (scanneren på GitHub Pages)
ALLOWED_ORIGINS = {"https://spookenb-dotcom.github.io"}
_LOCAL_ORIGIN = re.compile(r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$")


def default_out_dir() -> Path:
    docs = Path.home() / "Documents"
    if not docs.exists():
        docs = Path.home()
    return docs / "Mona Tool" / "Lydbøger"


def default_web_dir() -> Path | None:
    """Scanneren ligger i repoets rod, én mappe over lydbog/."""
    here = Path(__file__).resolve().parent
    for cand in (here.parent.parent, here.parent.parent / "scanner", here.parent / "scanner"):
        if (cand / "index.html").exists() and (cand / "app.js").exists():
            return cand
    return None


def have_ffmpeg() -> bool:
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


class Job:
    def __init__(self, jid: str, folder: Path):
        self.id = jid
        self.folder = folder
        self.state = "venter"
        self.pct = 0.0
        self.message = "Venter…"
        self.files: list[Path] = []
        self.error: str | None = None
        self.created = time.time()

    def as_json(self) -> dict:
        return {
            "id": self.id, "tilstand": self.state, "pct": round(self.pct, 3), "besked": self.message,
            "fejl": self.error, "mappe": str(self.folder),
            "filer": [{"nr": i, "navn": f.name, "bytes": f.stat().st_size if f.exists() else 0,
                       "url": f"/api/job/{self.id}/fil/{i}"} for i, f in enumerate(self.files)],
        }


class State:
    def __init__(self, out_dir: Path, web_dir: Path | None, engine: str = "edge"):
        self.engine = engine
        self.out_dir = out_dir
        self.web_dir = web_dir
        self.jobs: dict[str, Job] = {}
        self.lock = threading.Lock()   # én lydbog ad gangen (TTS-tjenesten bryder sig ikke om mange)


def _unique_dir(base: Path, name: str) -> Path:
    d = base / name
    i = 2
    while d.exists() and any(d.iterdir()):
        d = base / f"{name} ({i})"
        i += 1
    d.mkdir(parents=True, exist_ok=True)
    return d


def run_job(state: State, job: Job, epub_path: Path, opts: dict):
    with state.lock:
        try:
            job.state, job.message = "kører", "Læser e-bogen…"
            book = read_book(epub_path)
            if opts.get("kapitler"):
                lo, _, hi = opts["kapitler"].partition("-")
                book.chapters = book.chapters[int(lo) - 1:int(hi or lo)]
            if not book.chapters:
                raise ValueError("E-bogen har ingen tekst")
            engine = make_engine(opts["motor"], book.language, opts.get("stemme"), opts["koen"], opts["tempo"])
            job.message = f"Indtaler {len(book.chapters)} kapitel/kapitler med {engine.voice}…"

            def tick(done, total):
                job.pct = 0.95 * done / max(1, total)
                job.message = f"Indtaler… {done} af {total} bidder"

            def log(msg):
                print(f"[{job.id}] {msg}", flush=True)
                if msg.startswith("Kapitel"):
                    job.message = msg

            res = build_audiobook(book, engine, job.folder, formats=opts["format"],
                                  progress=log, tick=tick)
            job.message = "Pakker filerne…"
            if res.get("m4b"):
                job.files.append(Path(res["m4b"]))
            if res.get("mp3"):
                z = job.folder / f"{_safe(book.title)} - mp3.zip"
                with zipfile.ZipFile(z, "w", zipfile.ZIP_STORED) as zf:
                    for p in res["mp3"]:
                        zf.write(p, p.name)
                job.files.append(z)
            job.pct, job.state = 1.0, "færdig"
            job.message = f"Færdig: {book.title}"
        except Exception as e:  # vises i scanneren
            traceback.print_exc()
            job.state, job.error = "fejl", str(e) or e.__class__.__name__
            job.message = "Fejl: " + job.error


def make_handler(state: State):
    class Handler(SimpleHTTPRequestHandler):
        server_version = "MonaLydbog/" + __version__

        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(state.web_dir or Path.cwd()), **kw)

        def log_message(self, fmt, *args):
            if "/api/job/" in (self.path or "") and " 200 " in (fmt % args if args else fmt):
                return  # undgå spam fra fremskridts-forespørgsler
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

        # ---------- hjælpere
        def _origin_ok(self) -> str | None:
            o = self.headers.get("Origin")
            if not o:
                return None
            if o in ALLOWED_ORIGINS or _LOCAL_ORIGIN.match(o):
                return o
            host = self.headers.get("Host", "")
            if o.split("://", 1)[-1] == host:  # samme adresse (fx mobil via --lan)
                return o
            return None

        def _cors(self):
            o = self._origin_ok()
            if o:
                self.send_header("Access-Control-Allow-Origin", o)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Private-Network", "true")

        def _json(self, obj, code=200):
            data = json.dumps(obj, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self._cors()
            self.end_headers()
            self.wfile.write(data)

        def _is_local_client(self) -> bool:
            return self.client_address[0] in ("127.0.0.1", "::1", "::ffff:127.0.0.1")

        def end_headers(self):
            if not self.path.startswith("/api/"):
                self.send_header("Cache-Control", "no-cache")
            super().end_headers()

        # ---------- metoder
        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "600")
            self.end_headers()

        def do_GET(self):
            u = urlparse(self.path)
            parts = [p for p in u.path.split("/") if p]
            if u.path == "/api/status":
                return self._json({"app": "mona-lydbog", "version": __version__, "ffmpeg": have_ffmpeg(),
                                   "motorer": list(ENGINES), "mappe": str(state.out_dir),
                                   "lokal": self._is_local_client()})
            if len(parts) >= 3 and parts[:2] == ["api", "job"]:
                job = state.jobs.get(parts[2])
                if not job:
                    return self._json({"fejl": "Ukendt job"}, 404)
                if len(parts) == 3:
                    return self._json(job.as_json())
                if len(parts) == 5 and parts[3] == "fil" and parts[4].isdigit() and int(parts[4]) < len(job.files):
                    return self._send_file(job.files[int(parts[4])])
                return self._json({"fejl": "Ukendt fil"}, 404)
            if u.path.startswith("/api/"):
                return self._json({"fejl": "Ukendt adresse"}, 404)
            if any(seg.startswith(".") for seg in parts):
                return self._json({"fejl": "Ukendt adresse"}, 404)
            if not state.web_dir:
                return self._json({"app": "mona-lydbog", "besked": "Serveren kører. Åbn scanneren og tryk Lav lydbog."})
            return super().do_GET()

        def _send_file(self, path: Path):
            size = path.stat().st_size
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(path.name)[0] or
                             ("audio/mp4" if path.suffix == ".m4b" else "application/octet-stream"))
            self.send_header("Content-Length", str(size))
            self.send_header("Content-Disposition", "attachment; filename*=UTF-8''" + quote(path.name))
            self._cors()
            self.end_headers()
            with open(path, "rb") as f:
                shutil.copyfileobj(f, self.wfile, 1 << 20)

        def do_POST(self):
            u = urlparse(self.path)
            parts = [p for p in u.path.split("/") if p]
            if self.headers.get("Origin") and not self._origin_ok():
                return self._json({"fejl": "Adressen må ikke bruge serveren"}, 403)
            if u.path == "/api/lydbog":
                return self._new_job(parse_qs(u.query))
            if len(parts) == 4 and parts[:2] == ["api", "job"] and parts[3] == "aabn":
                job = state.jobs.get(parts[2])
                if not job:
                    return self._json({"fejl": "Ukendt job"}, 404)
                if not self._is_local_client():
                    return self._json({"fejl": "Kun fra pc'en selv"}, 403)
                open_folder(job.folder)
                return self._json({"ok": True})
            return self._json({"fejl": "Ukendt adresse"}, 404)

        def _new_job(self, q: dict):
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > MAX_UPLOAD:
                return self._json({"fejl": "Send en EPUB (højst 300 MB)"}, 400)
            data = self.rfile.read(n)
            if not data.startswith(b"PK"):
                return self._json({"fejl": "Filen er ikke en EPUB"}, 400)
            g = lambda k, d=None: (q.get(k) or [d])[0]
            motor = g("motor") or state.engine
            if motor not in ENGINES:
                return self._json({"fejl": f"Ukendt motor {motor}"}, 400)
            try:
                tempo = min(2.0, max(0.5, float(g("tempo", "1.0"))))
            except ValueError:
                tempo = 1.0
            fmt = tuple(f for f in (g("format", "mp3,m4b") or "").split(",") if f in ("mp3", "m4b")) or ("mp3", "m4b")
            kap = g("kapitler")
            if kap and not re.fullmatch(r"\d+(-\d+)?", kap):
                kap = None
            name = _safe(g("navn") or "bog")
            jid = uuid.uuid4().hex[:10]
            folder = _unique_dir(state.out_dir, f"{name} - lydbog")
            epub_path = folder / f"{name}.epub"
            epub_path.write_bytes(data)
            job = Job(jid, folder)
            state.jobs[jid] = job
            opts = {"motor": motor, "koen": g("koen", "kvinde") if g("koen") in ("kvinde", "mand") else "kvinde",
                    "tempo": tempo, "format": fmt, "kapitler": kap, "stemme": g("stemme")}
            threading.Thread(target=run_job, args=(state, job, epub_path, opts), daemon=True).start()
            return self._json({"id": jid, "mappe": str(folder)})

    return Handler


def open_folder(folder: Path):
    try:
        if sys.platform.startswith("win"):
            os.startfile(str(folder))  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(folder)])
        else:
            subprocess.Popen(["xdg-open", str(folder)])
    except Exception as e:
        print("Kunne ikke åbne mappen:", e)


def lan_ip() -> str | None:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
    except OSError:
        return None


def make_server(port: int = DEFAULT_PORT, web_dir: str | Path | None = "auto",
                out_dir: str | Path | None = None, lan: bool = False, engine: str = "edge") -> ThreadingHTTPServer:
    """Lav serveren uden at starte den (til Windows-appen og tests)."""
    wd = default_web_dir() if web_dir == "auto" else (Path(web_dir) if web_dir else None)
    state = State(Path(out_dir) if out_dir else default_out_dir(), wd, engine)
    state.out_dir.mkdir(parents=True, exist_ok=True)
    httpd = ThreadingHTTPServer(("0.0.0.0" if lan else "127.0.0.1", port), make_handler(state))
    httpd.daemon_threads = True
    httpd.mona_state = state  # type: ignore[attr-defined]
    return httpd


def serve(port: int = DEFAULT_PORT, web_dir: str | Path | None = "auto", out_dir: str | Path | None = None,
          lan: bool = False, open_browser: bool = False, engine: str = "edge"):
    """Start serveren og bliv ved, til den stoppes (Ctrl+C)."""
    try:
        httpd = make_server(port, web_dir, out_dir, lan, engine)
    except OSError:
        print(f"Port {port} er optaget. Kører Mona Tool lydbog allerede?")
        raise
    st = httpd.mona_state  # type: ignore[attr-defined]
    url = f"http://localhost:{port}/"
    print("Mona Tool lydbog-server kører.")
    if st.web_dir:
        print(f"  Scanner:  {url}")
    else:
        print("  Åbn scanneren (https://spookenb-dotcom.github.io/Mona-Tool/) og tryk 'Lav lydbog'.")
    if lan and (ip := lan_ip()):
        print(f"  Mobil på samme wifi: http://{ip}:{port}/")
    print(f"  Lydbøger gemmes i: {st.out_dir}")
    if not have_ffmpeg():
        print("  ADVARSEL: ffmpeg mangler. Installer med:  winget install Gyan.FFmpeg")
    print("Luk vinduet (eller tryk Ctrl+C) for at stoppe.")
    if open_browser:
        threading.Timer(0.8, webbrowser.open, args=(url if st.web_dir else
                                                     "https://spookenb-dotcom.github.io/Mona-Tool/",)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
