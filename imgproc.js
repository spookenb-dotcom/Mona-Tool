// Mona Tool – billedbehandling til bedre tekstgenkendelse af mobilfotos.
// Arbejder på {data: Uint8ClampedArray (RGBA), width, height} (som canvas ImageData).
(function (root) {
  'use strict';

  function toGray(img) {
    const { data, width, height } = img, g = new Float32Array(width * height);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    return { g, width, height };
  }

  function integral(g, w, h, sq) {
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        const v = g[y * w + x]; row += sq ? v * v : v;
        I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
      }
    }
    return I;
  }
  function boxSum(I, w, x0, y0, x1, y1) { // inklusiv-eksklusiv
    const W = w + 1; return I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
  }

  // Middel lysstyrke 0-255 (til "for mørkt"-advarsel)
  function meanLuma(img, step) {
    const { data } = img; step = step || 16; let s = 0, n = 0;
    for (let i = 0; i < data.length; i += 4 * step) { s += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]; n++; }
    return n ? s / n : 0;
  }

  // Skarphed (varians af Laplace) – lav værdi = uskarpt billede
  function sharpness(img) {
    const { g, width: w, height: h } = toGray(img); let s = 0, s2 = 0, n = 0;
    for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
      const i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      s += l; s2 += l * l; n++;
    }
    return n ? s2 / n - (s / n) ** 2 : 0;
  }

  // Udjævn ujævnt lys og lav lokal sort/hvid (Sauvola). Returnerer ny RGBA ImageData-lignende.
  // Retter skygger og mørke hjørner, som ellers giver "volapyk".
  function enhance(img, opts) {
    opts = opts || {};
    const { g, width: w, height: h } = toGray(img);
    const r = Math.max(8, Math.round(Math.min(w, h) / (opts.windowDiv || 40)));
    const k = opts.k != null ? opts.k : 0.2;
    // 1) Lysudjævning: divider med lokal baggrund (stort vindue)
    const R = r * 3, I = integral(g, w, h);
    const norm = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
        const mean = boxSum(I, w, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
        norm[y * w + x] = Math.min(255, g[y * w + x] / Math.max(8, mean * 1.08) * 230);
      }
    }
    const out = new Uint8ClampedArray(w * h * 4);
    if (opts.binarize === false) {
      for (let j = 0; j < norm.length; j++) { const v = norm[j]; out[j * 4] = out[j * 4 + 1] = out[j * 4 + 2] = v; out[j * 4 + 3] = 255; }
      return { data: out, width: w, height: h };
    }
    // 2) Sauvola på det udjævnede billede
    const I1 = integral(norm, w, h), I2 = integral(norm, w, h, true);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), n = (x1 - x0) * (y1 - y0);
        const m = boxSum(I1, w, x0, y0, x1, y1) / n;
        const sd = Math.sqrt(Math.max(0, boxSum(I2, w, x0, y0, x1, y1) / n - m * m));
        const t = m * (1 + k * (sd / 128 - 1));
        const v = norm[y * w + x] > t ? 255 : 0, o = (y * w + x) * 4;
        out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255;
      }
    }
    // Fjern sorte kanter (bogens kant, skygger) i en smal margen
    const m = Math.round(Math.min(w, h) * (opts.margin != null ? opts.margin : 0.02));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      if (x < m || y < m || x >= w - m || y >= h - m) { const o = (y * w + x) * 4; out[o] = out[o + 1] = out[o + 2] = 255; }
    return { data: out, width: w, height: h };
  }

  // Homografi der sender 4 punkter (src) til 4 punkter (dst)
  function homography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [X, Y] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]); b.push(X);
      A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]); b.push(Y);
    }
    // Gauss-elimination
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) if (r !== c) {
        const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c];
      }
    }
    return b.map((v, i) => v / A[i][i]).concat(1);
  }

  // Ret perspektiv: corners = [tl, tr, br, bl] i billedets pixels. Returnerer udrettet RGBA.
  function warp(img, corners, maxSide) {
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const [tl, tr, br, bl] = corners;
    let W = Math.max(d(tl, tr), d(bl, br)), H = Math.max(d(tl, bl), d(tr, br));
    const s = Math.min(1, (maxSide || 2600) / Math.max(W, H)); W = Math.round(W * s); H = Math.round(H * s);
    const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], corners); // ud -> ind
    const { data, width: iw, height: ih } = img, out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const z = Hm[6] * x + Hm[7] * y + 1;
      const sx = (Hm[0] * x + Hm[1] * y + Hm[2]) / z, sy = (Hm[3] * x + Hm[4] * y + Hm[5]) / z;
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, o = (y * W + x) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= iw - 1 || y0 >= ih - 1) { out[o] = out[o + 1] = out[o + 2] = 255; out[o + 3] = 255; continue; }
      const i00 = (y0 * iw + x0) * 4, i10 = i00 + 4, i01 = i00 + iw * 4, i11 = i01 + 4;
      for (let c = 0; c < 3; c++)
        out[o + c] = (data[i00 + c] * (1 - fx) + data[i10 + c] * fx) * (1 - fy) + (data[i01 + c] * (1 - fx) + data[i11 + c] * fx) * fy;
      out[o + 3] = 255;
    }
    return { data: out, width: W, height: H };
  }

  // Forsøg at finde sidens 4 hjørner automatisk (lys side mod mørkere baggrund).
  // Returnerer [tl,tr,br,bl] eller null hvis usikkert.
  function findPage(img) {
    const sc = Math.min(1, 400 / Math.max(img.width, img.height));
    const w = Math.max(2, Math.round(img.width * sc)), h = Math.max(2, Math.round(img.height * sc));
    // Lille kopi, og udjævn ujævnt lys med et stort vindue, så mørke hjørner ikke snyder
    const sm = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const si = (Math.min(img.height - 1, Math.round(y / sc)) * img.width + Math.min(img.width - 1, Math.round(x / sc))) * 4, o = (y * w + x) * 4;
      sm[o] = img.data[si]; sm[o + 1] = img.data[si + 1]; sm[o + 2] = img.data[si + 2]; sm[o + 3] = 255;
    }
    const small = toGray(enhance({ data: sm, width: w, height: h }, { binarize: false, windowDiv: 5 })).g;
    // Udjævn lys groft og find Otsu-tærskel
    const hist = new Array(256).fill(0); small.forEach(v => hist[Math.min(255, v | 0)]++);
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, th = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue; const wF = small.length - wB; if (!wF) break;
      sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2;
      if (v > best) { best = v; th = t; }
    }
    // Største sammenhængende lyse område (siden), via flood fill fra midten-ish
    const mask = new Uint8Array(w * h); for (let i = 0; i < mask.length; i++) mask[i] = small[i] > th ? 1 : 0;
    // luk små huller (tekst er mørk inde i siden): dilation 2x
    for (let it = 0; it < 3; it++) {
      const m2 = mask.slice();
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!mask[i] && (mask[i - 1] + mask[i + 1] + mask[i - w] + mask[i + w]) >= 2) m2[i] = 1; }
      mask.set(m2);
    }
    const lab = new Int32Array(w * h).fill(-1); let bestLab = -1, bestSize = 0, cur = 0;
    for (let s = 0; s < w * h; s++) {
      if (!mask[s] || lab[s] >= 0) continue;
      const st = [s]; lab[s] = cur; let size = 0;
      while (st.length) {
        const i = st.pop(); size++; const x = i % w, y = (i / w) | 0;
        [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].forEach(([a, b]) => {
          if (a >= 0 && b >= 0 && a < w && b < h) { const j = b * w + a; if (mask[j] && lab[j] < 0) { lab[j] = cur; st.push(j); } }
        });
      }
      if (size > bestSize) { bestSize = size; bestLab = cur; } cur++;
    }
    if (bestSize < w * h * 0.15 || bestSize > w * h * 0.97) return null;
    // Hjørner = ekstrempunkter for x+y og x-y
    let tl, tr, br, bl, a = 1e9, b = -1e9, c = -1e9, e = 1e9;
    for (let i = 0; i < w * h; i++) if (lab[i] === bestLab) {
      const x = i % w, y = (i / w) | 0;
      if (x + y < a) { a = x + y; tl = [x, y]; } if (x + y > c) { c = x + y; br = [x, y]; }
      if (x - y > b) { b = x - y; tr = [x, y]; } if (x - y < e) { e = x - y; bl = [x, y]; }
    }
    return [tl, tr, br, bl].map(([x, y]) => [x / sc, y / sc]);
  }

  const api = { toGray, meanLuma, sharpness, enhance, warp, homography, findPage };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MonaImg = api;
})(typeof self !== 'undefined' ? self : this);
