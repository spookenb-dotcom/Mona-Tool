"""Server-test: send en EPUB som scanneren gør, vent på lydbogen og hent filerne."""
import io
import json
import sys
import threading
import time
import urllib.request
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from make_sample import make
from mona_lydbog.server import make_server


def _req(url, data=None, method=None, origin=None):
    r = urllib.request.Request(url, data=data, method=method)
    if origin:
        r.add_header("Origin", origin)
    return urllib.request.urlopen(r, timeout=30)


def test_server_roundtrip(tmp_path):
    epub = tmp_path / "proeve.epub"
    make(epub)
    httpd = make_server(port=0, web_dir=None, out_dir=tmp_path / "ud")
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"
    try:
        st = json.load(_req(base + "/api/status"))
        assert st["app"] == "mona-lydbog" and "tone" in st["motorer"]

        # Fremmed side må ikke starte job
        try:
            _req(base + "/api/lydbog?motor=tone", epub.read_bytes(), "POST", origin="https://ond.example")
            assert False, "burde afvises"
        except urllib.error.HTTPError as e:
            assert e.code == 403

        r = _req(base + "/api/lydbog?motor=tone&navn=Mona%20ved%20havet", epub.read_bytes(), "POST",
                 origin="https://spookenb-dotcom.github.io")
        assert r.headers["Access-Control-Allow-Origin"] == "https://spookenb-dotcom.github.io"
        jid = json.load(r)["id"]
        for _ in range(120):
            job = json.load(_req(f"{base}/api/job/{jid}"))
            if job["tilstand"] in ("færdig", "fejl"):
                break
            time.sleep(0.25)
        assert job["tilstand"] == "færdig", job
        names = [f["navn"] for f in job["filer"]]
        assert names == ["Mona ved havet.m4b", "Mona ved havet - mp3.zip"]
        m4b = _req(base + job["filer"][0]["url"]).read()
        assert len(m4b) > 1000 and m4b[4:8] == b"ftyp"
        z = zipfile.ZipFile(io.BytesIO(_req(base + job["filer"][1]["url"]).read()))
        assert len(z.namelist()) == 2 and all(n.endswith(".mp3") for n in z.namelist())
        assert (tmp_path / "ud" / "Mona ved havet - lydbog" / "Mona ved havet.epub").exists()
    finally:
        httpd.shutdown()


def test_serves_scanner(tmp_path):
    (tmp_path / "index.html").write_text("<h1>scanner</h1>")
    (tmp_path / ".git").mkdir()
    (tmp_path / ".git" / "config").write_text("hemmelig")
    httpd = make_server(port=0, web_dir=tmp_path, out_dir=tmp_path / "ud")
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"
    try:
        assert b"scanner" in _req(base + "/").read()
        try:
            _req(base + "/.git/config")
            assert False
        except urllib.error.HTTPError as e:
            assert e.code == 404
    finally:
        httpd.shutdown()
