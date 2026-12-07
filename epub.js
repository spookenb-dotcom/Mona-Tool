// Mona – EPUB-bygger og tekstoprydning.
// Virker både i browseren (window.MonaEpub) og i Node (module.exports) til test.
(function (root) {
  'use strict';

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Ryd OCR-tekst op: fjern sidetal, saml orddeling over linjeskift,
  // og saml linjer til afsnit (tom linje = nyt afsnit).
  function cleanText(raw, opts) {
    opts = opts || {};
    let lines = String(raw || '').replace(/\r/g, '').split('\n').map(l => l.replace(/\s+$/, ''));
    if (opts.removePageNumbers !== false) {
      // Kun første/sidste ikke-tomme linje, hvis den er et rent tal
      const idx = lines.map((l, i) => l.trim() ? i : -1).filter(i => i >= 0);
      // Sidetal: "12", "– 12 –", "Side 12", og romertal ("xii") nederst
      const num = /^[-–—\s.·•|]*(side\s*)?\d{1,4}[-–—\s.·•|]*$/i, roman = /^[-–—\s.·•]*[ivxlcdm]{1,6}[-–—\s.·•]*$/i;
      const first = idx[0], last = idx[idx.length - 1];
      if (first !== undefined && num.test(lines[first])) lines[first] = '';
      if (last !== undefined && (num.test(lines[last]) || (last !== first && roman.test(lines[last])))) lines[last] = '';
    }
    const paragraphs = [];
    let cur = '';
    for (const line of lines) {
      const t = line.trim();
      if (!t) { if (cur) paragraphs.push(cur); cur = ''; continue; }
      if (!cur) cur = t;
      else if (/[A-Za-zÆØÅæøåÄÖÜäöüé]-$/.test(cur) && /^[a-zæøåäöüé]/.test(t)) cur = cur.slice(0, -1) + t;
      else cur += ' ' + t;
    }
    if (cur) paragraphs.push(cur);
    return paragraphs;
  }

  // Lav OCR-linjer (med placering) om til tekst, hvor afsnit adskilles af en tom linje.
  // lines: [{text, x0, x1, y0, y1}]. Gætter afsnit ud fra indrykning, korte linjer og luft.
  function layoutToText(lines) {
    lines = (lines || []).map(l => ({ ...l, text: String(l.text || '').trim() })).filter(l => l.text);
    if (!lines.length) return '';
    const sorted = a => a.slice().sort((x, y) => x - y);
    const pct = (a, q) => { const b = sorted(a); return b[Math.min(b.length - 1, Math.floor(b.length * q))]; };
    const wide = lines.filter(l => l.text.length > 25);
    const ref = wide.length ? wide : lines;
    const left = pct(ref.map(l => l.x0), 0), right = pct(ref.map(l => l.x1), 0.9);
    const width = Math.max(1, right - left);
    const lh = pct(lines.map(l => l.y1 - l.y0), 0.5) || 1;
    const gaps = []; for (let i = 1; i < lines.length; i++) gaps.push(lines[i].y0 - lines[i - 1].y1);
    const normalGaps = gaps.filter(g => g < lh * 1.5);
    const gap = normalGaps.length ? pct(normalGaps, 0.5) : lh * 0.4;
    const charW = width / Math.max(20, pct(ref.map(l => l.text.length), 0.9));
    const isHeading = l => (l.x0 - left) > charW * 4 && (l.x1 - l.x0) < width * 0.7;
    const out = [];
    lines.forEach((l, i) => {
      const prev = lines[i - 1];
      const centered = isHeading(l);
      let brk = false;
      if (prev) {
        if (l.y0 - prev.y1 > gap + lh * 0.6) brk = true;                       // ekstra luft
        if (l.x0 - left > charW * 1.5) brk = true;                              // indrykning
        if (prev.x1 < right - width * 0.12 && /[.!?:»"”…]$/.test(prev.text)) brk = true; // kort slutlinje
        if (centered || isHeading(prev)) brk = true;                            // overskrift / sidetal
      }
      if (brk) out.push('');
      out.push(l.text);
    });
    return out.join('\n');
  }

  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9æøåäöüé]+/g, '');

  // pages: [{text, chapter?: bool, chapterTitle?: string}]
  // chapter=true markerer at et nyt kapitel starter. Tom titel = brug sidens første korte linje.
  // Linjer som "Kapitel 3", "KAPITEL TRE", "3", "III", "Første kapitel", "Prolog"
  const CHAPTER_LINE = /^((kapitel|kap\.?|chapter|del|bog|part)\s+[\p{L}\d]{1,12}|[\p{L}]{4,12}\s+(kapitel|del)|\d{1,3}|[IVXLC]{1,7}|prolog|epilog|forord|efterord|indledning)\.?$/iu;
  const isTerminal = s => /[.,;!?:]$/.test(s);
  // Fjern løbende sidehoveder/-fødder: første/sidste linje, der går igen på flere sider (tal i kanten ignoreres).
  // Kapitelsider springes over, så overskriften bliver stående.
  function stripRepeated(pages) {
    const edge = t => String(t || '').split('\n').map(l => l.trim()).filter(Boolean);
    const k = l => norm(l.replace(/^\d{1,4}\s+/, '').replace(/\s+\d{1,4}$/, ''));
    const cand = pages.map(p => { const ls = edge(p.text); return ls.length < 3 ? [] : [ls[0], ls[ls.length - 1]]; });
    const count = new Map();
    cand.forEach(c => new Set(c.map(k)).forEach(x => x.length >= 3 && count.set(x, (count.get(x) || 0) + 1)));
    return pages.map((p, i) => {
      if (p.chapter) return p;
      const bad = new Set(cand[i].filter(l => l.length <= 70 && !isTerminal(l) && (count.get(k(l)) || 0) >= 2));
      if (!bad.size) return p;
      const ls = String(p.text).split('\n'), nz = ls.map((l, j) => l.trim() ? j : -1).filter(j => j >= 0);
      [nz[0], nz[nz.length - 1]].forEach(j => { if (j !== undefined && bad.has(ls[j].trim())) ls[j] = ''; });
      return { ...p, text: ls.join('\n') };
    });
  }

  // Faste ord i selve e-bogen følger bogens sprog (ikke appens sprog)
  const LABELS = {
    da: { chapter: 'Kapitel', untitled: 'Uden titel', unknown: 'Ukendt', toc: 'Indhold', cover: 'Forside' },
    no: { chapter: 'Kapittel', untitled: 'Uten tittel', unknown: 'Ukjent', toc: 'Innhold', cover: 'Omslag' },
    sv: { chapter: 'Kapitel', untitled: 'Utan titel', unknown: 'Okänd', toc: 'Innehåll', cover: 'Omslag' },
    de: { chapter: 'Kapitel', untitled: 'Ohne Titel', unknown: 'Unbekannt', toc: 'Inhalt', cover: 'Umschlag' },
    en: { chapter: 'Chapter', untitled: 'Untitled', unknown: 'Unknown', toc: 'Contents', cover: 'Cover' },
  };
  function labels(lang) { return LABELS[String(lang || 'da').slice(0, 2)] || LABELS.en; }

  function buildChapters(pages, opts) {
    opts = opts || {};
    const chapters = [];
    let cur = null;
    if (opts.removeHeaders !== false && opts.removePageNumbers !== false) pages = stripRepeated(pages);
    pages.forEach((p, i) => {
      const paras = cleanText(p.text, opts);
      const starts = p.chapter || (p.chapterTitle != null && p.chapterTitle !== false) || !cur;
      if (starts) {
        let title = (p.chapterTitle || '').trim();
        if (title) {
          // Overskriften står allerede i titlen: fjern dens linjer fra teksten
          const tk = norm(title);
          for (let n = 0; n < 3 && paras.length > 1; n++) {
            const pk = norm(paras[0]);
            if (paras[0].length <= 80 && pk && (tk.includes(pk) || CHAPTER_LINE.test(paras[0].trim()))) paras.shift(); else break;
          }
        } else if (paras.length && paras[0].length <= 60 && !/[.,;!?]$/.test(paras[0]) && paras.length > 1) {
          title = paras.shift();
        }
        cur = { title: title || labels(opts.lang).chapter + ' ' + (chapters.length + 1), paragraphs: [] };
        chapters.push(cur);
      } else if (cur.paragraphs.length && paras.length) {
        // Afsnit, der fortsætter over sideskift
        const last = cur.paragraphs[cur.paragraphs.length - 1];
        if (!/[.!?:»"”)\]…]$/.test(last) && /^[a-zæøåäöüé]/.test(paras[0])) {
          cur.paragraphs[cur.paragraphs.length - 1] = /[A-Za-zæøåÆØÅ]-$/.test(last)
            ? last.slice(0, -1) + paras.shift() : last + ' ' + paras.shift();
        }
      }
      cur.paragraphs.push(...paras);
    });
    return chapters;
  }

  function uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  function xhtml(title, body, lang) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}">
<head><meta charset="UTF-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${body}
</body>
</html>`;
  }

  // book: {title, author, lang, chapters:[{title, paragraphs}], cover?: Uint8Array|Blob (jpeg)}
  // JSZip: constructor. Returnerer Promise<Blob|Uint8Array>
  async function makeEpub(book, JSZip, outType) {
    const lang = book.lang || 'da';
    const id = 'urn:uuid:' + uuid();
    const L = labels(lang);
    const title = book.title || L.untitled;
    const author = book.author || L.unknown;
    const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const zip = new JSZip();
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`);
    zip.file('OEBPS/style.css', `body{font-family:serif;line-height:1.5;margin:0 5%}
h1{text-align:center;margin:2em 0 1em}
p{text-indent:1.5em;margin:0;text-align:justify}
h1+p{text-indent:0}
.titlepage{text-align:center;margin-top:30%}
.titlepage p{text-indent:0;text-align:center;font-size:1.2em}
.cover{text-align:center;margin:0;padding:0}
.cover img{max-width:100%;max-height:100%}`);

    const manifest = [], spine = [], navItems = [], ncxItems = [];
    if (book.cover) {
      const ct = /png/.test(book.coverType || '') ? 'image/png' : 'image/jpeg';
      const cf = ct === 'image/png' ? 'cover.png' : 'cover.jpg';
      zip.file('OEBPS/' + cf, book.cover);
      manifest.push(`<item id="cover-image" href="${cf}" media-type="${ct}" properties="cover-image"/>`);
      zip.file('OEBPS/cover.xhtml', xhtml(title, `<div class="cover"><img src="${cf}" alt="${L.cover}"/></div>`, lang));
      manifest.push('<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>');
      spine.push('<itemref idref="cover"/>');
    }
    zip.file('OEBPS/title.xhtml', xhtml(title,
      `<div class="titlepage"><h1>${esc(title)}</h1><p>${esc(author)}</p></div>`, lang));
    manifest.push('<item id="titlepage" href="title.xhtml" media-type="application/xhtml+xml"/>');
    spine.push('<itemref idref="titlepage"/>');

    book.chapters.forEach((ch, i) => {
      const n = i + 1, file = `chapter${n}.xhtml`;
      const body = `<section epub:type="chapter"><h1>${esc(ch.title)}</h1>\n` +
        ch.paragraphs.map(p => `<p>${esc(p)}</p>`).join('\n') + '\n</section>';
      zip.file('OEBPS/' + file, xhtml(ch.title, body, lang));
      manifest.push(`<item id="ch${n}" href="${file}" media-type="application/xhtml+xml"/>`);
      spine.push(`<itemref idref="ch${n}"/>`);
      navItems.push(`<li><a href="${file}">${esc(ch.title)}</a></li>`);
      ncxItems.push(`<navPoint id="np${n}" playOrder="${n}"><navLabel><text>${esc(ch.title)}</text></navLabel><content src="${file}"/></navPoint>`);
    });

    zip.file('OEBPS/nav.xhtml', xhtml(L.toc,
      `<nav epub:type="toc" id="toc"><h1>${L.toc}</h1><ol>\n${navItems.join('\n')}\n</ol></nav>`, lang));
    manifest.push('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>');
    zip.file('OEBPS/toc.ncx', `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${id}"/></head>
<docTitle><text>${esc(title)}</text></docTitle>
<navMap>${ncxItems.join('')}</navMap>
</ncx>`);
    manifest.push('<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>');
    manifest.push('<item id="css" href="style.css" media-type="text/css"/>');

    zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${id}</dc:identifier>
<dc:title>${esc(title)}</dc:title>
<dc:creator>${esc(author)}</dc:creator>
<dc:language>${lang}</dc:language>
<meta property="dcterms:modified">${modified}</meta>
${book.cover ? '<meta name="cover" content="cover-image"/>' : ''}
</metadata>
<manifest>
${manifest.join('\n')}
</manifest>
<spine toc="ncx">
${spine.join('\n')}
</spine>
</package>`);

    return zip.generateAsync({ type: outType || 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
  }

  const api = { cleanText, layoutToText, buildChapters, makeEpub, esc, labels };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MonaEpub = api;
})(typeof self !== 'undefined' ? self : this);
