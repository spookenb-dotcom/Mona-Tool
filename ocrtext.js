// Mona – efterbehandling af OCR: retter typiske danske fejl (æ/ø/å, l/1 …),
// fjerner sidetal og løbende sidehoveder, og finder kapitelstarter.
// Virker både i browseren (window.MonaText) og i Node (module.exports) til test.
(function (root) {
  'use strict';
  const Epub = root.MonaEpub || (typeof require === 'function' ? require('./epub.js') : null);
  const Ord = root.MonaOrd || (typeof require === 'function' ? require('./ordliste.js') : { words: new Set() });

  // ---------- Hjælpere ----------
  const median = a => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  const pct = (a, q) => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * q))]; };
  const LETTER = /[\p{L}]/u;
  const isUpper = s => s === s.toUpperCase() && s !== s.toLowerCase();
  // Bogstaver og tal uden tegn, til at sammenligne linjer på tværs af sider
  const key = s => String(s || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '');
  function lev(a, b) {
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  const similar = (a, b) => a && b && lev(a, b) <= Math.max(1, Math.floor(Math.max(a.length, b.length) * 0.2));

  // Gør VERSALER til almindelig skrift: "HUSET VED VANDET" -> "Huset ved vandet"
  function sentenceCase(s) {
    s = String(s || '').trim();
    const letters = s.replace(/[^\p{L}]/gu, '');
    if (letters.length < 2 || !isUpper(letters)) return s;
    const low = s.toLowerCase();
    return low.replace(/\p{L}/u, c => c.toUpperCase());
  }

  // ---------- Tegn-rettelser (uafhængigt af ordliste) ----------
  function fixChars(s) {
    return String(s || '').normalize('NFC')
      .replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/ﬀ/g, 'ff').replace(/ﬃ/g, 'ffi').replace(/ﬄ/g, 'ffl')
      .replace(/¬/g, '-').replace(/[‐‑]/g, '-')
      .replace(/,,/g, '„').replace(/<</g, '«').replace(/>>/g, '»')
      .replace(/^[|¦!l]\s+(?=\p{Lu})/u, '')           // streg fra bogryggen foran linjen
      .replace(/^[|¦]+\s*|\s*[|¦]+$/g, '')
      .replace(/\s+\|\s+/g, ' ')
      .replace(/\s+([,;:!?](?:\s|$))/g, '$1').replace(/\s+\.(?!\.)(?=\s|$)/g, '.')
      .replace(/\s{2,}/g, ' ').trim();
  }

  // ---------- Ord-rettelser med ordliste ----------
  // Bogstaver som Tesseract ofte forveksler i danske bøger
  const CONF = {
    e: ['ø', 'æ'], o: ['ø'], '0': ['ø', 'o', 'Ø', 'O'], a: ['å', 'æ'], æ: ['a', 'e', 'ø'], ø: ['o', 'e'], å: ['a'],
    '1': ['l', 'i', 'I'], i: ['l'], l: ['i'], c: ['e'], ä: ['æ', 'å'], ö: ['ø'], ó: ['ø', 'o'], ò: ['ø', 'o'], ô: ['ø', 'o'],
    õ: ['ø', 'å'], à: ['å', 'a'], á: ['å', 'a'], â: ['å', 'a'], ã: ['å', 'a'], 'ŝ': ['s'],
    E: ['Ø', 'Æ'], O: ['Ø'], A: ['Å', 'Æ'], Æ: ['A', 'Ø'], Ø: ['O'], Å: ['A'], Ä: ['Æ', 'Å'], Ö: ['Ø'], I: ['l'],
  };
  const MULTI = [['ae', 'æ'], ['oe', 'ø'], ['aa', 'å'], ['æ', 'ae'], ['ø', 'oe'], ['rn', 'm'], ['m', 'rn'], ['cl', 'd'], ['li', 'h'], ['ii', 'ü']];
  const FOREIGN = /[äöóòôõàáâãÄÖ]/;
  const DAN_FALLBACK = { ä: 'æ', ö: 'ø', Ä: 'Æ', Ö: 'Ø', ó: 'ø', ò: 'ø', ô: 'ø', õ: 'ø', ã: 'å', â: 'å', à: 'å' };

  function edits1(w) {
    const out = new Set();
    for (let i = 0; i < w.length; i++) {
      const alts = CONF[w[i]]; if (alts) alts.forEach(a => out.add(w.slice(0, i) + a + w.slice(i + 1)));
    }
    MULTI.forEach(([f, t]) => { let i = w.indexOf(f); while (i >= 0) { out.add(w.slice(0, i) + t + w.slice(i + f.length)); i = w.indexOf(f, i + 1); } });
    return out;
  }
  // Behold store/små bogstaver fra originalen
  function keepCase(orig, fixed) {
    if (orig.length > 1 && isUpper(orig.replace(/[^\p{L}]/gu, ''))) return fixed.toUpperCase();
    if (isUpper(orig[0]) || /^[0-9]/.test(orig) && isUpper(fixed[0])) return fixed[0].toUpperCase() + fixed.slice(1);
    return fixed;
  }

  function Lexicon(base) {
    this.count = new Map();
    this.base = base || Ord.words;
  }
  Lexicon.prototype.add = function (w, n) { w = w.toLowerCase(); this.count.set(w, (this.count.get(w) || 0) + (n || 1)); };
  Lexicon.prototype.score = function (w) {
    w = w.toLowerCase();
    return (this.base.has(w) ? 3 : 0) + (this.count.get(w) || 0);
  };
  Lexicon.prototype.has = function (w) { return this.score(w) > 0; };

  // Ret ét ord (kun bogstaver/tal, uden tegnsætning). conf = Tesseracts sikkerhed 0-100.
  function correctToken(tok, conf, lex, lang) {
    if (!tok || tok.length > 30) return tok;
    const mixed = /\p{L}/u.test(tok) && /[01]/.test(tok);
    const foreign = FOREIGN.test(tok);
    const unsure = conf == null || conf < 90;
    if (!mixed && !foreign && !unsure) return tok;
    const low = tok.toLowerCase();
    if (!mixed && !foreign && lex.has(low)) return tok;
    if (/^\d+$/.test(tok) || tok.length === 1 && !mixed) return tok;
    // Find det bedste kendte ord inden for 1-2 forvekslinger
    let best = null, bestScore = 0;
    const consider = (c, penalty) => {
      const s = lex.score(c) - penalty;
      if (s > bestScore) { best = c; bestScore = s; }
    };
    const e1 = edits1(low);
    e1.forEach(c => consider(c, 0));
    if (!best && tok.length >= 4) e1.forEach(c => edits1(c).forEach(c2 => consider(c2, 0.5)));
    // Meget usikre ord: ét vilkårligt bogstav forkert, hvis bogen selv har ordet flere gange
    if (!best && conf != null && conf < 60 && low.length >= 5 && !lex.has(low)) {
      lex.count.forEach((n, c) => { if (n >= 3 && c.length === low.length && lev(c, low) === 1) consider(c, 0); });
    }
    if (best && !lex.has(low)) return keepCase(tok, best);
    if (best && bestScore >= 3 && lex.score(low) < 1) return keepCase(tok, best);
    // Uden ordliste-match: ret kun helt åbenlyse fejl
    let t = tok;
    if (mixed && /^[\p{L}01]+$/u.test(t)) t = t.replace(/(?<=\p{L})1|1(?=\p{Ll})/gu, 'l').replace(/(?<=\p{L})0|0(?=\p{L})/gu, 'o');
    if (foreign && (lang || 'dan').startsWith('dan') && unsure) t = t.replace(/[äöÄÖóòôõãâà]/g, c => DAN_FALLBACK[c]);
    return t;
  }

  // Ret alle ord i en linje. line.words: [{text, conf}] fra Tesseract (valgfri)
  function correctLine(line, lex, lang) {
    const words = line.words && line.words.length ? line.words : String(line.text).split(/\s+/).map(t => ({ text: t, conf: line.conf }));
    let fixes = 0;
    const out = words.map(w => String(w.text).replace(/[\p{L}\p{N}]+/gu, tok => {
      const f = correctToken(tok, w.conf, lex, lang); if (f !== tok) fixes++; return f;
    }));
    return { text: fixChars(out.join(' ')), fixes };
  }

  // ---------- Sidetal, sidehoveder og kapitler ----------
  const NUMWORD = 'et|en|to|tre|fire|fem|seks|syv|otte|ni|ti|elleve|tolv|tretten|fjorten|femten|seksten|sytten|atten|nitten|tyve|enogtyve|toogtyve|treogtyve|fireogtyve|femogtyve|tredive|fyrre|halvtreds';
  const ORDWORD = 'første|anden|andet|tredje|fjerde|femte|sjette|syvende|ottende|niende|tiende|ellevte|tolvte|trettende|fjortende|femtende|sekstende|syttende|attende|nittende|tyvende';
  const SPECIAL = /^(prolog|epilog|forord|efterord|indledning|efterskrift|epilogue|prologue|foreword|introduction|afslutning|tak|taksigelser)$/i;
  const RE_KAP = new RegExp(`^(kapitel|kap\\.?|chapter|del|bog|part)\\s+(\\d{1,3}|[ivxlc]{1,7}|${NUMWORD}|${ORDWORD})\\.?$`, 'i');
  const RE_ORDKAP = new RegExp(`^(${ORDWORD})\\s+(kapitel|del|bog)$`, 'i');
  const RE_NUM = /^(\d{1,3}|[IVXLC]{1,7})\.?$/;
  const isPageNum = t => {
    const s = String(t).replace(/[\s\-–—.·•|*()[\]]/g, '');
    return /^\d{1,4}$/.test(s) || /^[ivxlcdm]{1,6}$/i.test(s) || /^(side|s)\d{1,4}$/i.test(s);
  };
  // Linje med sidetal i kanten og tekst, fx "12   SOMMEREN VED FJORDEN" eller "Brevene 13"
  const edgeNum = t => /^\s*\d{1,4}\s+\S/.test(t) || /\S\s+\d{1,4}\s*$/.test(t);
  const stripEdgeNum = t => String(t).replace(/^\s*\d{1,4}\s+/, '').replace(/\s+\d{1,4}\s*$/, '');
  function romanToInt(s) {
    const v = { i: 1, v: 5, x: 10, l: 50, c: 100 }; let n = 0; s = s.toLowerCase();
    for (let i = 0; i < s.length; i++) { const a = v[s[i]], b = v[s[i + 1]] || 0; if (!a) return null; n += a < b ? -a : a; }
    return n > 0 && n < 200 ? n : null;
  }
  const isChapterLine = t => { t = String(t).trim(); return RE_KAP.test(t) || RE_ORDKAP.test(t) || RE_NUM.test(t) || SPECIAL.test(t); };

  // Lav kapitlets titel ud fra overskriftens linjer
  function makeTitle(texts, lang) {
    texts = texts.map(t => fixChars(t)).filter(t => /[\p{L}\p{N}]/u.test(t));
    if (!texts.length) return '';
    let num = null, numLine = -1, lead = null;
    texts.forEach((t, i) => {
      if (num != null || lead) return;
      let m = t.match(RE_KAP);
      if (m) { num = m[2]; numLine = i; if (!/^(kapitel|kap\.?|chapter)$/i.test(m[1])) lead = sentenceCase(t); return; }
      if (RE_ORDKAP.test(t)) { lead = sentenceCase(t); numLine = i; return; }
      m = t.match(RE_NUM); if (m) { num = m[1]; numLine = i; }
    });
    const rest = texts.filter((_, i) => i !== numLine).map(sentenceCase).join(' ').trim();
    if (lead) return lead.replace(/\.$/, '') + (rest ? ': ' + rest : '');
    if (num != null) {
      if (/^[ivxlc]+$/i.test(num)) num = romanToInt(num) || num.toUpperCase();
      else if (!/^\d+$/.test(num)) num = num.toLowerCase();
      return (String(lang || 'dan').startsWith('eng') ? 'Chapter ' : 'Kapitel ') + num + (rest ? ': ' + rest : '');
    }
    return rest;
  }

  // Del en sides OCR-linjer i roller ud fra placering:
  // 'pagenum' (sidetal), 'header'/'footer' (løbende sidehoved/-fod), 'heading' (kapiteloverskrift), 'body'.
  // lines: [{text, x0, y0, x1, y1, conf?, words?}]; w, h = billedets størrelse
  function analyzePage(lines, w, h) {
    const L = (lines || []).map(l => ({ ...l, text: fixChars(l.text), role: 'body' }))
      .filter(l => /[\p{L}\p{N}]/u.test(l.text)).sort((a, b) => a.y0 - b.y0);
    if (!L.length) return { lines: L, chapter: null };
    h = h || Math.max(...L.map(l => l.y1)); w = w || Math.max(...L.map(l => l.x1));
    const wide = L.filter(l => l.text.length > 20);
    const ref = wide.length >= 3 ? wide : L;
    const lh = median(ref.map(l => l.y1 - l.y0)) || 1;
    const steps = []; for (let i = 1; i < ref.length; i++) { const d = ref[i].y0 - ref[i - 1].y0; if (d > 0 && d < lh * 2.5) steps.push(d); }
    const pitch = median(steps) || lh * 1.3;
    const left = pct(ref.map(l => l.x0), 0.1), right = pct(ref.map(l => l.x1), 0.9);
    const bw = Math.max(1, right - left), mid = (left + right) / 2;
    const extra = (a, b) => (b.y0 - a.y0) - pitch;                 // luft ud over normal linjeafstand
    const short = l => l.text.length < 70 && (l.x1 - l.x0) < bw * 0.85;
    const junk = l => l.text.replace(/[^\p{L}\p{N}]/gu, '').length <= 3; // fx et sidetal læst som "w"

    // Top: op til to linjer (fx sidehoved og sidetal hver for sig)
    for (let k = 0; k < 2; k++) {
      const i = L.findIndex(l => l.role === 'body'); const T = L[i], N = L[i + 1];
      if (!T || !N || T.y0 > h * 0.18) break;
      const iso = extra(T, N) > lh * 0.6, small = (T.y1 - T.y0) < lh * 0.8;
      if ((isPageNum(T.text) || junk(T)) && (iso || small)) T.role = 'pagenum';
      else if (short(T) && !isChapterLine(T.text) && (iso && T.y0 < h * 0.12 || edgeNum(T.text) || small && T.y0 < h * 0.08)) T.role = 'header';
      else break;
    }
    // Bund
    for (let k = 0; k < 2; k++) {
      let i = -1; for (let j = L.length - 1; j >= 0; j--) if (L[j].role === 'body') { i = j; break; }
      const B = L[i], P = L[i - 1];
      if (!B || B.y0 < h * 0.8) break;
      const iso = !P || extra(P, B) > lh * 0.6;
      if ((isPageNum(B.text) || junk(B)) && iso) B.role = 'pagenum';
      else if (short(B) && iso && (B.y0 > h * 0.88 || edgeNum(B.text))) B.role = 'footer';
      else break;
    }

    // Kapiteloverskrift: korte linjer i toppen af teksten, centrerede eller med stor skrift, efterfulgt af luft
    const body = L.filter(l => l.role === 'body');
    let chapter = null;
    const head = [];
    for (let i = 0; i < Math.min(3, body.length - 1); i++) {
      const l = body[i], cx = (l.x0 + l.x1) / 2, ht = l.y1 - l.y0;
      const centered = Math.abs(cx - mid) < bw * 0.1 && (l.x1 - l.x0) < bw * 0.75;
      const big = ht > lh * 1.3;
      if ((centered || big || isChapterLine(l.text)) && l.text.length < 80 && !/[,;]$/.test(l.text)) head.push(l); else break;
    }
    // Overskriften skal efterfølges af luft
    while (head.length) {
      const last = head[head.length - 1], next = body[head.length];
      if (next && extra(last, next) > lh * 0.5) break;
      head.pop();
    }
    if (head.length) {
      const pattern = head.some(l => isChapterLine(l.text));
      const low = head[0].y0 > h * 0.18;
      const huge = head.some(l => (l.y1 - l.y0) > lh * 1.6);
      if (pattern || low || huge) {
        head.forEach(l => { l.role = 'heading'; });
        chapter = { title: makeTitle(head.map(l => l.text)) };
      }
    }
    return { lines: L, chapter, lh, pitch, left, right };
  }

  // Store bogstaver midt i en sætning efter linjeskift: "… gik tilbage\nOg jeg …" -> "og"
  const LOWER_OK = new Set('og at en et den det der som men for til på med af han hun sig ham hende var er har havde jeg vi så om ikke da når hvor kun mig dig'.split(' '));
  function fixLineStarts(lines, right, bw) {
    for (let i = 1; i < lines.length; i++) {
      const a = lines[i - 1], b = lines[i];
      if (a.role !== 'body' || b.role !== 'body') continue;
      if (/[.!?:»«"”…)]$/.test(a.text) || a.x1 < right - bw * 0.12) continue;
      const m = b.text.match(/^(\p{Lu}\p{Ll}*)(?=[\s,]|$)/u);
      if (m && LOWER_OK.has(m[1].toLowerCase())) b.text = m[1].toLowerCase() + b.text.slice(m[1].length);
    }
  }

  // Behandl hele bogen. pages: [{lines, width, height}] (OCR-linjer pr. side, i bogens rækkefølge)
  // Returnerer pr. side: {text, removed: [{text, kind}], chapter: {title}|null, fixes}
  function finishBook(pages, opts) {
    opts = opts || {};
    const lang = opts.lang || 'dan';
    const dan = lang.startsWith('dan') || lang.startsWith('nor');
    const A = pages.map(p => p && p.lines ? analyzePage(p.lines, p.width, p.height) : null);
    // Ordliste: grundliste + bogens egne sikre ord
    const lex = new Lexicon(dan ? Ord.words : new Set());
    A.forEach(a => a && a.lines.forEach(l => (l.words || []).forEach(wd => {
      if (wd.conf >= 90) String(wd.text).replace(/[\p{L}]+/gu, t => { if (t.length > 1 && !FOREIGN.test(t)) lex.add(t); });
    })));
    if (!dan) lex.base = new Set();
    A.forEach(a => { if (!a) return; a.fixes = 0; a.lines.forEach(l => {
      if (l.role === 'pagenum' || opts.correct === false) return;
      const r = correctLine(l, lex, lang); l.text = r.text; a.fixes += r.fixes;
    }); });
    // Løbende sidehoveder/-fødder: linjer øverst/nederst, der går igen på flere sider
    if (opts.removeHeaders !== false) {
      const cands = [];
      A.forEach((a, pi) => {
        if (!a) return;
        const body = a.lines.filter(l => l.role === 'body' || l.role === 'header' || l.role === 'footer');
        const first = body[0], last = body[body.length - 1];
        const h = pages[pi].height || Math.max(...a.lines.map(l => l.y1));
        if (first && first.y0 < h * 0.2 && first.text.length < 70 && !/[.,;!?]$/.test(first.text)) cands.push({ l: first, pi });
        if (last && last !== first && last.y0 > h * 0.8 && last.text.length < 70 && !/[.,;!?]$/.test(last.text)) cands.push({ l: last, pi });
      });
      const headingKeys = [];
      A.forEach((a, pi) => a && a.lines.forEach(l => { if (l.role === 'heading') headingKeys.push({ k: key(stripEdgeNum(l.text)), pi }); }));
      cands.forEach(c => {
        const k = key(stripEdgeNum(c.l.text)); if (k.length < 3) return;
        const pagesWith = new Set([c.pi]);
        cands.forEach(o => { if (o.pi !== c.pi && similar(k, key(stripEdgeNum(o.l.text)))) pagesWith.add(o.pi); });
        headingKeys.forEach(o => { if (o.pi !== c.pi && similar(k, o.k)) pagesWith.add(o.pi); });
        if (pagesWith.size >= 2 && c.l.role === 'body') c.l.role = c.l.y0 < (pages[c.pi].height || 1e9) / 2 ? 'header' : 'footer';
      });
    } else {
      A.forEach(a => a && a.lines.forEach(l => { if (l.role === 'header' || l.role === 'footer') l.role = 'body'; }));
    }
    if (opts.removePageNumbers === false) A.forEach(a => a && a.lines.forEach(l => { if (l.role === 'pagenum') l.role = 'body'; }));

    return A.map(a => {
      if (!a) return null;
      const bw = Math.max(1, a.right - a.left);
      fixLineStarts(a.lines, a.right, bw);
      const keep = a.lines.filter(l => l.role === 'body' || l.role === 'heading');
      const removed = a.lines.filter(l => !(l.role === 'body' || l.role === 'heading')).map(l => ({ text: l.text, kind: l.role }));
      const chapter = a.chapter && opts.chapters !== false
        ? { title: makeTitle(a.lines.filter(l => l.role === 'heading').map(l => l.text), lang) } : null;
      const text = Epub ? Epub.layoutToText(keep.map(l => ({ text: l.text, x0: l.x0, x1: l.x1, y0: l.y0, y1: l.y1 })))
        : keep.map(l => l.text).join('\n');
      return { text, removed, chapter, fixes: a.fixes };
    });
  }

  const api = { fixChars, correctToken, correctLine, analyzePage, finishBook, makeTitle, sentenceCase,
    isChapterLine, isPageNum, Lexicon, key, similar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MonaText = api;
})(typeof self !== 'undefined' ? self : this);
