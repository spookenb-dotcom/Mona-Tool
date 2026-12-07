"""Kommandolinje: python -m mona_lydbog min_bog.epub"""
from __future__ import annotations
import argparse
from pathlib import Path

from .builder import build_audiobook
from .engines import ENGINES, VOICES, make_engine
from .readers import read_book


def main(argv=None):
    p = argparse.ArgumentParser(prog="mona_lydbog", description="Lav lydbog ud fra EPUB eller tekst.")
    p.add_argument("bog", nargs="?", help=".epub, .txt eller .md")
    p.add_argument("-o", "--ud", help="Mappe til lydbogen (standard: ved siden af bogen)")
    p.add_argument("--motor", choices=list(ENGINES), default="edge", help="TTS-motor (standard: edge)")
    p.add_argument("--stemme", help="Præcist stemme-id, fx da-DK-JeppeNeural")
    p.add_argument("--køn", "--kon", dest="gender", default="kvinde", choices=["kvinde", "mand"])
    p.add_argument("--sprog", choices=["da", "en"], help="Gættes hvis udeladt")
    p.add_argument("--tempo", type=float, default=1.0, help="1.0 = normal, 1.1 = 10%% hurtigere")
    p.add_argument("--format", default="mp3,m4b", help="mp3, m4b eller mp3,m4b")
    p.add_argument("--titel")
    p.add_argument("--forfatter")
    p.add_argument("--kun-kapitler", help="Fx 1-3 for at lave en hurtig prøve")
    p.add_argument("--uden-kapiteltitler", action="store_true", help="Læs ikke kapiteltitlen op")
    p.add_argument("--behold-arbejdsfiler", action="store_true")
    p.add_argument("--vis-stemmer", action="store_true", help="Vis de indbyggede stemmevalg")
    g = p.add_argument_group("server (scanneren laver lydbog med ét tryk)")
    g.add_argument("--server", action="store_true", help="Start den lokale lydbog-server")
    g.add_argument("--port", type=int, default=8765)
    g.add_argument("--lan", action="store_true", help="Tillad mobiler på samme wifi")
    g.add_argument("--web", help="Mappe med scanneren, der serveres på / (standard: findes selv)")
    g.add_argument("--aabn", action="store_true", help="Åbn scanneren i browseren")
    a = p.parse_args(argv)

    if a.server:
        from .server import serve
        serve(port=a.port, web_dir=a.web or "auto", out_dir=a.ud, lan=a.lan, open_browser=a.aabn, engine=a.motor)
        return

    if a.vis_stemmer:
        for eng, table in VOICES.items():
            for (lang, g), v in table.items():
                print(f"{eng:6} {lang} {g:7} {v}")
        return
    if not a.bog:
        p.error("angiv en bog")

    book = read_book(a.bog, title=a.titel, author=a.forfatter, language=a.sprog)
    if a.kun_kapitler:
        lo, _, hi = a.kun_kapitler.partition("-")
        book.chapters = book.chapters[int(lo) - 1:int(hi or lo)]
    engine = make_engine(a.motor, book.language, a.stemme, a.gender, a.tempo)
    print(f"Bog: {book.title} / {book.author or 'ukendt forfatter'} | sprog: {book.language} | "
          f"{len(book.chapters)} kapitler | stemme: {engine.name}:{engine.voice}")
    out = Path(a.ud) if a.ud else Path(a.bog).with_suffix("").parent / f"{Path(a.bog).stem} - lydbog"
    build_audiobook(book, engine, out, formats=tuple(f.strip() for f in a.format.split(",")),
                    announce_titles=not a.uden_kapiteltitler, keep_work=a.behold_arbejdsfiler)


if __name__ == "__main__":
    main()
