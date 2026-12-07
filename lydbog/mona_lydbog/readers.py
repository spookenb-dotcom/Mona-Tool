"""Læs bøger: EPUB (fx fra scanner-modulet) og ren tekst / Markdown."""
from __future__ import annotations
import posixpath
import re
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote
from xml.etree import ElementTree as ET

from .models import Book, Chapter
from .textprep import clean_text, guess_language

# Overskrifter der starter et nyt kapitel i ren tekst
_HEADING = re.compile(
    r"^\s*(?:#{1,2}\s+.+"                                   # Markdown: # Titel
    r"|(?:kapitel|chapter)\s+\w+\b.*"                         # Kapitel 3 / Chapter IV / Kapitel et
    r"|(?:del|part)\s+(?:\d+|[IVXLC]+)\b.*"                  # Del 2 (kun med tal)
    r"|(?:prolog|epilog|prologue|epilogue|forord|efterord|indledning)\s*[:.]?)\s*$",
    re.IGNORECASE,
)


def read_book(path: str | Path, title: str | None = None, author: str | None = None,
              language: str | None = None) -> Book:
    path = Path(path)
    ext = path.suffix.lower()
    if ext == ".epub":
        book = read_epub(path)
    elif ext in (".txt", ".md", ".markdown"):
        book = read_text(path)
    else:
        raise ValueError(f"Kan ikke læse filtypen {ext!r}. Brug .epub, .txt eller .md")
    if title:
        book.title = title
    if author:
        book.author = author
    if language:
        book.language = language
    if not book.language:
        book.language = guess_language(" ".join(c.text for c in book.chapters[:5]))
    book.language = book.language[:2].lower()
    return book


# ---------------------------------------------------------------- ren tekst
def read_text(path: Path) -> Book:
    raw = path.read_text(encoding="utf-8-sig")
    chapters: list[Chapter] = []
    cur_title, cur_lines = None, []

    def flush():
        body = clean_text("\n".join(cur_lines))
        if body or cur_title:
            chapters.append(Chapter(cur_title or "Indledning", body))

    for line in raw.splitlines():
        if _HEADING.match(line) and len(line.strip()) < 100:
            flush()
            cur_title, cur_lines = line.strip().lstrip("#").strip(), []
        else:
            cur_lines.append(line)
    flush()
    chapters = [c for c in chapters if c.text.strip()]
    if not chapters:
        raise ValueError("Fandt ingen tekst i filen")
    return Book(title=path.stem.replace("_", " "), chapters=chapters)


# ---------------------------------------------------------------- EPUB
class _XhtmlText(HTMLParser):
    BLOCK = {"p", "div", "br", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote",
             "section", "tr", "hr"}
    SKIP = {"script", "style", "head", "title"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.heading: str | None = None
        self._skip = 0
        self._in_h = False
        self._h_buf: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self._skip += 1
        if tag in ("h1", "h2", "h3") and self.heading is None:
            self._in_h = True
        if tag in self.BLOCK:
            self.parts.append("\n\n")

    def handle_endtag(self, tag):
        if tag in self.SKIP and self._skip:
            self._skip -= 1
        if tag in ("h1", "h2", "h3") and self._in_h:
            self._in_h = False
            h = " ".join("".join(self._h_buf).split())
            if h:
                self.heading = h
        if tag in self.BLOCK:
            self.parts.append("\n\n")

    def handle_data(self, data):
        if self._skip:
            return
        if self._in_h:
            self._h_buf.append(data)
        self.parts.append(data)

    def text(self) -> str:
        raw = "".join(self.parts)
        paras = [" ".join(p.split()) for p in re.split(r"\n\s*\n", raw)]
        return "\n\n".join(p for p in paras if p)


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def read_epub(path: Path) -> Book:
    with zipfile.ZipFile(path) as z:
        container = ET.fromstring(z.read("META-INF/container.xml"))
        opf_path = next(e.get("full-path") for e in container.iter() if _local(e.tag) == "rootfile")
        opf_dir = posixpath.dirname(opf_path)
        opf = ET.fromstring(z.read(opf_path))

        def href_to_zip(href: str, base: str = opf_dir) -> str:
            return posixpath.normpath(posixpath.join(base, unquote(href.split("#")[0])))

        meta = {"title": "", "creator": "", "language": ""}
        cover_id = None
        manifest: dict[str, dict] = {}
        spine: list[str] = []
        toc_id = None
        for e in opf.iter():
            t = _local(e.tag)
            if t in meta and not meta[t] and e.text:
                meta[t] = e.text.strip()
            elif t == "meta" and e.get("name") == "cover":
                cover_id = e.get("content")
            elif t == "item":
                manifest[e.get("id")] = {"href": href_to_zip(e.get("href")),
                                         "type": e.get("media-type", ""),
                                         "props": e.get("properties", "")}
            elif t == "spine":
                toc_id = e.get("toc")
            elif t == "itemref" and e.get("linear", "yes") != "no":
                spine.append(e.get("idref"))

        # Kapiteltitler fra indholdsfortegnelsen (EPUB3 nav eller EPUB2 NCX)
        toc_titles: dict[str, str] = {}
        nav = next((m for m in manifest.values() if "nav" in m["props"].split()), None)
        try:
            if nav:
                root = ET.fromstring(z.read(nav["href"]))
                for a in root.iter():
                    if _local(a.tag) == "a" and a.get("href"):
                        label = " ".join("".join(a.itertext()).split())
                        toc_titles.setdefault(href_to_zip(a.get("href"), posixpath.dirname(nav["href"])), label)
            elif toc_id and toc_id in manifest:
                ncx_href = manifest[toc_id]["href"]
                root = ET.fromstring(z.read(ncx_href))
                for np_ in root.iter():
                    if _local(np_.tag) == "navPoint":
                        label = src = None
                        for c in np_.iter():
                            if _local(c.tag) == "text" and label is None:
                                label = (c.text or "").strip()
                            if _local(c.tag) == "content" and src is None:
                                src = c.get("src")
                        if label and src:
                            toc_titles.setdefault(href_to_zip(src, posixpath.dirname(ncx_href)), label)
        except (KeyError, ET.ParseError):
            pass

        chapters: list[Chapter] = []
        for idref in spine:
            item = manifest.get(idref)
            if not item or "html" not in item["type"]:
                continue
            if "nav" in item["props"].split():
                continue  # indholdsfortegnelsen skal ikke læses op
            p = _XhtmlText()
            p.feed(z.read(item["href"]).decode("utf-8", errors="replace"))
            text = p.text()
            in_toc = item["href"] in toc_titles
            if toc_titles and not in_toc:
                # Ikke i indholdsfortegnelsen: forside/titelside før første kapitel
                # springes over; senere filer er fortsættelsen af forrige kapitel.
                if chapters and text.strip():
                    chapters[-1].text += "\n\n" + text
                continue
            title = toc_titles.get(item["href"]) or p.heading
            if len(text) < 40 and not title:
                continue  # tomme sider, fx billedsider
            if title and text.startswith(title):
                text = text[len(title):].lstrip()  # titlen læses op separat
            if not text.strip():
                continue
            chapters.append(Chapter(title or f"Del {len(chapters) + 1}", text))

        cover, cover_ext = None, "jpg"
        cover_item = manifest.get(cover_id) if cover_id else None
        if not cover_item:
            cover_item = next((m for m in manifest.values() if "cover-image" in m["props"]), None)
        if cover_item and cover_item["type"].startswith("image/"):
            try:
                cover = z.read(cover_item["href"])
                cover_ext = "png" if "png" in cover_item["type"] else "jpg"
            except KeyError:
                pass

    return Book(title=meta["title"] or path.stem, author=meta["creator"],
                language=meta["language"], chapters=chapters, cover=cover, cover_ext=cover_ext)
