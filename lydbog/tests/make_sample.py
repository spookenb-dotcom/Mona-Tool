"""Laver en lille dansk prøve-EPUB til test."""
import base64
import struct
import sys
import zipfile
import zlib
from pathlib import Path


def _png(w=4, h=4):
    raw = b"".join(b"\x00" + b"\xcc\x33\x33" * w for _ in range(h))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


CHAPTERS = [
    ("Kapitel 1: Morgenen", ["Mona vågnede tidligt. Solen stod lavt over fjorden, og det var koldt.",
                            "Hun tog sin frakke på og gik ned til havnen for at se på bådene."]),
    ("Kapitel 2: Havnen", ["Ved kajen lå en gammel kutter. Den hed Marie og var malet blå.",
                          "– Er der nogen om bord? råbte hun. Men ingen svarede."]),
]


def make(path: Path):
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        z.writestr("META-INF/container.xml", '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
        z.writestr("OEBPS/text/title.xhtml", '<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Mona ved havet</h1><p>Testforfatter</p></body></html>')
        items = ['<item id="t" href="text/title.xhtml" media-type="application/xhtml+xml"/>']
        spine, nav = ['<itemref idref="t"/>'], []
        for i, (title, paras) in enumerate(CHAPTERS, 1):
            body = "".join(f"<p>{p}</p>" for p in paras)
            z.writestr(f"OEBPS/text/kap{i}.xhtml", f'<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>{title}</title></head><body><h1>{title}</h1>{body}</body></html>')
            items.append(f'<item id="k{i}" href="text/kap{i}.xhtml" media-type="application/xhtml+xml"/>')
            spine.append(f'<itemref idref="k{i}"/>')
            nav.append(f'<li><a href="text/kap{i}.xhtml">{title}</a></li>')
        z.writestr("OEBPS/nav.xhtml", f'<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>{"".join(nav)}</ol></nav></body></html>')
        z.writestr("OEBPS/cover.png", _png())
        z.writestr("OEBPS/content.opf", f'''<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">test</dc:identifier>
<dc:title>Mona ved havet</dc:title><dc:creator>Testforfatter</dc:creator><dc:language>da</dc:language></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/>{"".join(items)}</manifest>
<spine><itemref idref="nav"/>{"".join(spine)}</spine></package>''')


if __name__ == "__main__":
    make(Path(sys.argv[1] if len(sys.argv) > 1 else "proeve.epub"))
