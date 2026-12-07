// Mona Tool – logik til hurtig-scanning (serie-tilstand) og sortering af sider.
// Ingen DOM her, så det kan testes i Node.
(function (root) {
  'use strict';

  // ---------- Lille "fingeraftryk" af et billede ----------
  // Gråtone i et fast gitter, normaliseret (middel 0, spredning 32), så lys/eksponering ikke betyder noget.
  const TW = 48, TH = 64;
  function thumb(img, rect) {
    const { data, width } = img;
    const r = rect || { x: 0, y: 0, w: img.width, h: img.height };
    const out = new Float32Array(TW * TH), cnt = new Uint16Array(TW * TH);
    const step = Math.max(1, Math.floor(Math.min(r.w / TW, r.h / TH) / 3));
    for (let y = 0; y < r.h; y += step) {
      const ty = Math.min(TH - 1, (y * TH / r.h) | 0), yy = (r.y + y) | 0;
      for (let x = 0; x < r.w; x += step) {
        const tx = Math.min(TW - 1, (x * TW / r.w) | 0), i = (yy * width + ((r.x + x) | 0)) * 4;
        out[ty * TW + tx] += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]; cnt[ty * TW + tx]++;
      }
    }
    let s = 0, s2 = 0;
    for (let i = 0; i < out.length; i++) { out[i] /= cnt[i] || 1; s += out[i]; s2 += out[i] * out[i]; }
    const m = s / out.length, sd = Math.sqrt(Math.max(1e-6, s2 / out.length - m * m));
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - m) / Math.max(sd, 8) * 32;
    out.mean = m; // rå lysstyrke, til "for mørkt"
    return out;
  }
  function diff(a, b) {
    if (!a || !b) return Infinity;
    let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length;
  }

  // Andel af felterne der har ændret sig tydeligt (en hånd/side der bevæger sig).
  // Robust over for rystelser og støj, som kun giver små ændringer overalt.
  function changed(a, b, thr) {
    if (!a || !b) return 1;
    thr = thr || 24; let n = 0;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > thr) n++;
    return n / a.length;
  }

  // ---------- Sideskift-detektor ----------
  // Fodres med et fingeraftryk ca. 4-8 gange i sekundet. Tager billede, når
  //  1) der har været bevægelse siden sidste billede (en hånd der vender siden), og
  //  2) billedet derefter har ligget stille i holdMs, og
  //  3) det stille billede ikke er helt magen til sidste billede.
  // Det er bevidst lempeligt: hellere en dublet (kan slettes bagefter) end en manglende side.
  function createDetector(opts) {
    const o = Object.assign({ still: 0.045, move: 0.07, same: 3, holdMs: 700, minGapMs: 900, minLuma: 60 }, opts || {});
    let prev = null, last = null, lastAt = -1e9, stillSince = null, armed = true, peak = 0;
    return {
      opts: o,
      feed(t, now) {
        const motion = prev ? changed(prev, t) : 1; prev = t;
        if (motion > o.move) { armed = true; peak = Math.max(peak, motion); }
        if (motion < o.still) { if (stillSince == null) stillSince = now; } else stillSince = null;
        const held = stillSince == null ? 0 : now - stillSince;
        const dark = t.mean != null && t.mean < o.minLuma;
        let state, capture = false;
        if (dark) state = 'dark';
        else if (!armed) state = 'turn';                    // venter på at siden bliver vendt
        else if (held < o.holdMs) state = motion < o.still ? 'hold' : 'moving';
        else if (now - lastAt < o.minGapMs) state = 'hold';
        else if (last && diff(last, t) < o.same) { state = 'turn'; armed = false; } // intet nyt, kun en hånd forbi
        else { state = 'capture'; capture = true; }
        if (capture) { last = t; lastAt = now; armed = false; peak = 0; stillSince = null; }
        return { state, capture, motion, progress: Math.min(1, held / o.holdMs) };
      },
      // Manuelt billede taget: brug det som reference
      shot(t, now) { last = t; lastAt = now; armed = false; stillSince = null; },
      undo() { last = null; armed = true; },
      reset() { prev = last = null; armed = true; stillSince = null; lastAt = -1e9; }
    };
  }

  // ---------- Sidetal fra OCR-tekst ----------
  // Leder i de første og sidste 2 ikke-tomme linjer efter et rent tal (evt. med streger) eller et tal yderst på en kort linje.
  function pageNumber(text) {
    const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) return null;
    const cand = [lines[0], lines[lines.length - 1], lines[1], lines[lines.length - 2]].filter(Boolean);
    for (const l of cand) { const m = /^[-–—\s]*(\d{1,4})[-–—\s]*$/.exec(l); if (m) return +m[1]; }
    for (const l of cand.slice(0, 2)) {
      if (l.length > 40 || /^(kapitel|kap\.|del|bog|afsnit|chapter|part|teil|kapittel)\b/i.test(l)) continue;
      const m = /^(\d{1,4})\s+\D/.exec(l) || /\D\s+(\d{1,4})$/.exec(l); if (m) return +m[1];
    }
    return null;
  }
  // Sortér efter sidetal. Sider uden tal bliver hængende efter siden før dem.
  // Returnerer {order: [indeks...], numbered, missing: [tal...]}
  function sortByPageNumber(texts) {
    const nums = texts.map(pageNumber);
    const groups = []; let g = { key: -Infinity, idx: [] };
    nums.forEach((n, i) => { if (n != null) { groups.push(g); g = { key: n, idx: [i] }; } else g.idx.push(i); });
    groups.push(g);
    const first = groups.shift(); // sider før første sidetal (forside, titelblad…)
    groups.sort((a, b) => a.key - b.key);
    const order = first.idx.concat(...groups.map(x => x.idx));
    const sorted = groups.map(x => x.key), missing = [];
    for (let i = 1; i < sorted.length; i++) {
      const gap = sorted[i] - sorted[i - 1];
      if (gap > 1 && gap <= 20) for (let k = sorted[i - 1] + 1; k < sorted[i]; k++) missing.push(k);
    }
    return { order, numbered: sorted.length, missing };
  }

  // ---------- Dubletter ----------
  function textSim(a, b) { // andel fælles ord-trigrammer
    const grams = s => { const w = String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [], g = new Set();
      for (let i = 0; i + 2 < w.length; i++) g.add(w[i] + ' ' + w[i + 1] + ' ' + w[i + 2]); return g; };
    const A = grams(a), B = grams(b); if (A.size < 5 || B.size < 5) return null;
    let n = 0; A.forEach(x => { if (B.has(x)) n++; }); return n / Math.min(A.size, B.size);
  }
  // pages: [{text, sig}] → boolean[] (true = ligner siden lige før)
  function findDuplicates(pages, opts) {
    const o = Object.assign({ textSim: 0.8, imgDiff: 2.5 }, opts || {});
    return pages.map((p, i) => {
      if (!i) return false; const q = pages[i - 1];
      const ts = textSim(p.text, q.text);
      if (ts != null) return ts >= o.textSim;
      return !!(p.sig && q.sig) && diff(p.sig, q.sig) < o.imgDiff;
    });
  }

  // Flyt elementerne på plads "sel" (indeks) ind før indeks "before" (kan være arr.length = til sidst)
  function moveItems(arr, sel, before) {
    const set = new Set(sel), moving = arr.filter((_, i) => set.has(i));
    const rest = arr.filter((_, i) => !set.has(i));
    const at = arr.slice(0, before).filter((_, i) => !set.has(i)).length;
    rest.splice(at, 0, ...moving); return rest;
  }

  const api = { thumb, diff, changed, createDetector, pageNumber, sortByPageNumber, textSim, findDuplicates, moveItems, TW, TH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MonaBatch = api;
})(typeof self !== 'undefined' ? self : this);
