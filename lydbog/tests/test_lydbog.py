import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from make_sample import make
from mona_lydbog import read_book, build_audiobook
from mona_lydbog.engines import make_engine
from mona_lydbog.textprep import clean_text, split_chunks, guess_language


def test_clean_ocr():
    t = "Det var en for-\nfatter der\nskrev.\n\n12\n\nNyt afsnit."
    assert clean_text(t) == "Det var en forfatter der skrev.\n\nNyt afsnit."


def test_chunks_limit():
    text = ("Dette er en sætning. " * 400).strip()
    ch = split_chunks(text, 500)
    assert all(len(c) <= 500 for c in ch) and "".join(ch).replace(" ", "") == text.replace(" ", "")


def test_language():
    assert guess_language("Hun gik ned til havnen og så på bådene, men der var ikke nogen.") == "da"
    assert guess_language("She walked down to the harbour and it was cold, but nobody was there.") == "en"


def test_text_chapters(tmp_path):
    f = tmp_path / "bog.txt"
    f.write_text("Forord tekst her.\n\nKapitel 1\nFørste kapi-\ntel tekst.\n\nKapitel 2\nAndet.\n", encoding="utf-8")
    b = read_book(f)
    assert [c.title for c in b.chapters] == ["Indledning", "Kapitel 1", "Kapitel 2"]
    assert b.chapters[1].text == "Første kapitel tekst."


def test_epub_to_m4b(tmp_path):
    epub = tmp_path / "proeve.epub"
    make(epub)
    b = read_book(epub)
    assert b.title == "Mona ved havet" and b.language == "da" and b.cover
    assert [c.title for c in b.chapters] == ["Kapitel 1: Morgenen", "Kapitel 2: Havnen"]
    assert b.chapters[0].text.startswith("Mona vågnede")
    res = build_audiobook(b, make_engine("tone", "da"), tmp_path / "ud", progress=None)
    assert len(res["mp3"]) == 2 and all(p.stat().st_size > 1000 for p in res["mp3"])
    info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_chapters",
                                      "-show_format", str(res["m4b"])], capture_output=True, text=True).stdout)
    assert [c["tags"]["title"] for c in info["chapters"]] == ["Kapitel 1: Morgenen", "Kapitel 2: Havnen"]
    assert info["format"]["tags"]["title"] == "Mona ved havet"


def test_azure_ssml(monkeypatch):
    monkeypatch.setenv("AZURE_SPEECH_KEY", "x")
    monkeypatch.setenv("AZURE_SPEECH_REGION", "westeurope")
    e = make_engine("azure", "da", gender="mand", speed=1.1)
    assert e.voice == "da-DK-JeppeNeural"
    x = e.ssml('Hun sagde "Rør & <ikke>"\x01')
    assert 'xml:lang="da-DK"' in x and "&amp; &lt;ikke&gt;" in x and "\x01" not in x and 'rate="+10%"' in x


def test_azure_needs_key(monkeypatch):
    monkeypatch.delenv("AZURE_SPEECH_KEY", raising=False)
    import pytest
    with pytest.raises(RuntimeError):
        make_engine("azure", "en")
