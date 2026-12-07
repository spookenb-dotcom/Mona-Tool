"""Mona til Windows: starter scanner + lydbog i ét app-vindue.

Dobbeltklik på MonaTool.exe:
  1. starter den lokale server (mona_lydbog.server) på http://localhost:8765
     med web-scanneren på / og lydbogs-API'et på /api/...
  2. åbner et Edge-vindue i app-tilstand (uden adresselinje)
  3. stopper serveren, når vinduet lukkes (venter dog på en lydbog, der er i gang)

Ekstra (til test og fejlsøgning):
  MonaTool.exe --ingen-browser          kun serveren, ingen vindue
  MonaTool.exe --port 8800              anden port
  MonaTool.exe --lydbog bog.epub [...]  kør lydbogsværktøjet direkte (samme valg som python -m mona_lydbog)
"""
from __future__ import annotations
import argparse
import json
import os
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

APP_NAME = "Mona"
FROZEN = getattr(sys, "frozen", False)
BASE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent.parent))
DATA = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share") / APP_NAME


def setup_paths():
    """Gør medfølgende ffmpeg og mona_lydbog tilgængelige."""
    ff = BASE / "ffmpeg"
    if ff.is_dir():
        os.environ["PATH"] = str(ff) + os.pathsep + os.environ.get("PATH", "")
    if not FROZEN:  # kørsel fra repoet
        sys.path.insert(0, str(BASE / "lydbog"))


def setup_log():
    """Et vindues-program har ingen konsol, så alt output skrives til en logfil."""
    DATA.mkdir(parents=True, exist_ok=True)
    if FROZEN or sys.stdout is None:
        log = DATA / "mona-tool.log"
        if log.exists() and log.stat().st_size > 2_000_000:
            log.replace(log.with_suffix(".old.log"))
        f = open(log, "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = f
    print(f"\n===== {APP_NAME} startet {time.strftime('%Y-%m-%d %H:%M:%S')} =====", flush=True)


def web_dir() -> Path | None:
    for cand in (BASE / "web", BASE):
        if (cand / "index.html").exists() and (cand / "app.js").exists():
            return cand
    return None


def already_running(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/status", timeout=2) as r:
            return json.load(r).get("app") == "mona-lydbog"
    except Exception:
        return False


def find_edge() -> str | None:
    cands = []
    if sys.platform.startswith("win"):
        try:
            import winreg
            for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
                try:
                    with winreg.OpenKey(root, r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe") as k:
                        cands.append(winreg.QueryValue(k, None))
                except OSError:
                    pass
        except ImportError:
            pass
        for env in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"):
            if os.environ.get(env):
                cands.append(os.path.join(os.environ[env], "Microsoft", "Edge", "Application", "msedge.exe"))
    return next((c for c in cands if c and os.path.isfile(c)), None)


def edge_profile() -> Path:
    """Egen Edge-profil: så er vinduet vores eget, og scannerens gemte arbejde ligger samme sted hver gang."""
    prof = DATA / "edge-profil"
    prof.mkdir(parents=True, exist_ok=True)
    state = prof / "Local State"
    if not state.exists():  # Edge må ikke blive kørende i baggrunden, når vinduet lukkes
        state.write_text(json.dumps({"background_mode": {"enabled": False}}), encoding="utf-8")
    return prof


def open_window(url: str) -> subprocess.Popen | None:
    edge = find_edge()
    if edge:
        args = [edge, f"--app={url}", f"--user-data-dir={edge_profile()}", "--no-first-run",
                "--no-default-browser-check", "--disable-features=msEdgeSidebarV2", "--window-size=1100,900"]
        print("Åbner vindue:", " ".join(args), flush=True)
        return subprocess.Popen(args)
    print("Edge ikke fundet, bruger standardbrowseren", flush=True)
    webbrowser.open(url)
    return None


def jobs_running(httpd) -> bool:
    st = getattr(httpd, "mona_state", None)
    return bool(st and any(j.state in ("venter", "kører") for j in st.jobs.values()))


def message_box(text: str):
    if sys.platform.startswith("win"):
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, text, APP_NAME, 0x10)
            return
        except Exception:
            pass
    print(text, file=sys.stderr)


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    setup_paths()
    if argv and argv[0] == "--lydbog":
        setup_log()
        from mona_lydbog.cli import main as cli_main
        try:
            cli_main(argv[1:])
        except SystemExit as e:
            return e.code or 0
        except Exception:
            import traceback
            traceback.print_exc()
            return 1
        return 0

    p = argparse.ArgumentParser(prog="MonaTool")
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--ingen-browser", action="store_true")
    p.add_argument("--mappe", help="Hvor lydbøger gemmes (standard: Dokumenter\\Mona\\Lydbøger)")
    a = p.parse_args(argv)
    setup_log()
    url = f"http://localhost:{a.port}/"

    if already_running(a.port):
        print("Kører allerede, åbner bare et vindue", flush=True)
        if not a.ingen_browser:
            open_window(url)
        return 0

    from mona_lydbog.server import make_server, have_ffmpeg
    wd = web_dir()
    try:
        httpd = make_server(a.port, web_dir=wd, out_dir=a.mappe)
    except OSError as e:
        message_box(f"Mona could not start because port {a.port} is used by another program.\n"
                    f"Mona kunne ikke starte, fordi port {a.port} er optaget af et andet program.\n\n{e}")
        return 1
    print(f"Server: {url}  scanner: {wd}  ffmpeg: {have_ffmpeg()}  lydbøger: {httpd.mona_state.out_dir}", flush=True)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()

    if a.ingen_browser:
        try:
            t.join()
        except KeyboardInterrupt:
            pass
        return 0

    proc = open_window(url)
    if proc is None:  # standardbrowser: bliv kørende (næste start genbruger serveren)
        t.join()
        return 0
    proc.wait()
    while jobs_running(httpd):  # vinduet er lukket, men en lydbog er ved at blive lavet
        time.sleep(5)
    print("Vinduet er lukket, stopper.", flush=True)
    httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
