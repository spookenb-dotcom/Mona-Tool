// Mona – bogomslag: tegner et omslag (1000×1500 px) ud fra seriens periodebillede
// (bogens "omslag:" i billeder.json), seriens titel, bogens titel og seriefarven.
// Bruges til EPUB'ens forside (serier.js) og til hylden (konto-side.js).
// Virker i browseren (window.MonaOmslag) og i Node (module.exports) til test af tekstombrydning.
(function (root) {
  'use strict';
  const B = 1000, H = 1500;
  const SERIF = 'Georgia, "Noto Serif", "Times New Roman", serif';

  // Ombryd tekst til linjer, der højst er maks px brede.
  function ombryd(maal, tekst, maks) {
    const ord = String(tekst).split(/\s+/).filter(Boolean), linjer = [];
    let l = '';
    for (const o of ord) {
      const proeve = l ? l + ' ' + o : o;
      if (l && maal(proeve) > maks) { linjer.push(l); l = o; } else l = proeve;
    }
    if (l) linjer.push(l);
    return linjer;
  }

  function hex(f, a) {
    const m = /^#?([0-9a-f]{6})$/i.exec(f || '') ? f.replace('#', '') : '3b3a5a';
    const n = parseInt(m, 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }

  // Billedet beskæres, så det fylder fladen (som CSS object-fit: cover); fokusY 0–1 lodret.
  // forskyd (0–0.35) rykker billedet ned under titlen, fx når et ansigt sidder øverst i et portræt;
  // fladen over billedet er seriefarven, som toningen alligevel dækker.
  function tegnBillede(g, bmp, fokusY, forskyd) {
    const top = Math.max(0, Math.min(0.35, forskyd || 0)) * H, hoej = H - top;
    const s = Math.max(B / bmp.width, hoej / bmp.height);
    const w = bmp.width * s, h = bmp.height * s;
    g.save(); g.beginPath(); g.rect(0, top, B, hoej); g.clip();
    g.drawImage(bmp, (B - w) / 2, top + (hoej - h) * (fokusY == null ? 0.4 : fokusY), w, h);
    g.restore();
    if (top) { // blød overgang fra farvefladen til billedet
      const gr = g.createLinearGradient(0, top - 1, 0, top + 120);
      gr.addColorStop(0, 'rgba(12,10,14,1)'); gr.addColorStop(1, 'rgba(12,10,14,0)');
      g.fillStyle = gr; g.fillRect(0, top - 1, B, 121);
    }
  }

  /**
   * opts: { serie, bogTitel, nr, billede (ImageBitmap/HTMLImageElement eller null), fokusY, forskyd, sprog, bredde }
   * Returnerer et canvas. Uden billede bruges seriefarven alene.
   */
  function tegn(opts, canvas) {
    const { serie, bogTitel, nr, billede, fokusY, forskyd } = opts;
    const c = canvas || document.createElement('canvas');
    const bredde = Math.round(opts.bredde || B); // tegnes altid i 1000×1500 og skaleres til bredde
    c.width = bredde; c.height = Math.round(bredde * H / B);
    const g = c.getContext('2d');
    const k = bredde / B;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = forskyd ? '#0c0a0e' : (serie.farve || '#3b3a5a'); g.fillRect(0, 0, B, H);
    if (billede) tegnBillede(g, billede, fokusY, forskyd);

    // Mørk toning foroven til serietitlen og forneden til bogtitlen.
    let gr = g.createLinearGradient(0, 0, 0, H * 0.42);
    gr.addColorStop(0, 'rgba(12,10,14,.82)'); gr.addColorStop(0.6, 'rgba(12,10,14,.45)'); gr.addColorStop(1, 'rgba(12,10,14,0)');
    g.fillStyle = gr; g.fillRect(0, 0, B, H * 0.42);
    gr = g.createLinearGradient(0, H * 0.62, 0, H);
    gr.addColorStop(0, hex(serie.farve, 0)); gr.addColorStop(0.45, hex(serie.farve, 0.82)); gr.addColorStop(1, hex(serie.farve, 0.97));
    g.fillStyle = gr; g.fillRect(0, H * 0.62, B, H * 0.38);

    // Tynd lys ramme giver et roligt, klassisk udtryk.
    g.strokeStyle = 'rgba(255,248,235,.55)'; g.lineWidth = 3; g.strokeRect(30, 30, B - 60, H - 60);

    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 14 * k;

    // Serietitel: så stor som muligt på højst tre linjer.
    let str = 118, linjer;
    for (; str >= 64; str -= 4) {
      g.font = `600 ${str}px ${SERIF}`;
      linjer = ombryd(t => g.measureText(t).width, serie.titel, B - 150);
      if (linjer.length <= 3) break;
    }
    let y = 150 + str * 0.8;
    for (const l of linjer) { g.fillText(l, B / 2, y); y += str * 1.08; }

    // Tynd linje og epoke under titlen.
    g.shadowBlur = 8 * k;
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(B / 2 - 70, y - str * 0.45, 140, 3);
    g.font = `italic 40px ${SERIF}`;
    g.fillText(serie.epoke || '', B / 2, y + 22);

    // Bogtitel (højst tre linjer) og bognummer forneden, regnet op fra bunden.
    const en = (opts.sprog || serie.lang) === 'en';
    let bs = 76, bl;
    for (; bs >= 52; bs -= 8) {
      g.font = `italic ${bs}px ${SERIF}`;
      bl = ombryd(t => g.measureText(t).width, bogTitel || '', B - 160);
      if (bl.length <= 2) break;
    }
    bl = bl.slice(0, 3);
    const sidste = H - 150, foerste = sidste - (bl.length - 1) * bs * 1.1;
    g.fillStyle = '#fff';
    bl.forEach((l, i) => g.fillText(l, B / 2, foerste + i * bs * 1.1));
    g.font = `600 30px ${SERIF}`;
    g.fillStyle = 'rgba(255,255,255,.9)';
    if ('letterSpacing' in g) g.letterSpacing = '8px';
    g.fillText((en ? 'BOOK ' : 'BOG ') + (nr || 1), B / 2 + 4, foerste - bs - 6);
    if ('letterSpacing' in g) g.letterSpacing = '0px';

    g.font = `600 30px ${SERIF}`;
    if ('letterSpacing' in g) g.letterSpacing = '14px';
    g.fillStyle = 'rgba(255,255,255,.8)';
    g.fillText('MONA', B / 2 + 7, H - 62);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.shadowBlur = 0;
    return c;
  }

  // Hent et billede fra en adresse (Commons sender CORS-hoveder, så canvas'et ikke "smittes").
  async function hentBillede(url) {
    if (!url) return null;
    const blob = await (await fetch(url)).blob();
    return await createImageBitmap(blob);
  }

  async function somBlob(opts) {
    const c = tegn(opts);
    return await new Promise(res => c.toBlob(res, 'image/jpeg', 0.88));
  }

  // ---------- Commons ----------
  // Et omslag er { commons: 'Filnavn.jpg' } eller { url: 'https://…' }, evt. med fokusY og forskyd.
  // Commons' API giver en adresse på en udgave med højst `bredde` px (CORS tilladt med origin=*).
  const adresseCache = {};
  async function adresser(omslag, bredde) {
    const ud = {}, mangler = [];
    for (const o of omslag) {
      if (!o) continue;
      if (o.url) ud[o.url] = o.url;
      else if (o.commons) {
        const k = bredde + '|' + o.commons;
        if (adresseCache[k]) ud[o.commons] = adresseCache[k]; else if (!mangler.includes(o.commons)) mangler.push(o.commons);
      }
    }
    const navn = t => t.replace(/^File:/, '').replace(/_/g, ' ');
    for (let i = 0; i < mangler.length; i += 40) {
      const del = mangler.slice(i, i + 40);
      const api = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url&iiurlwidth=' + bredde +
        '&titles=' + encodeURIComponent(del.map(f => 'File:' + f).join('|'));
      const j = await (await fetch(api)).json();
      const norm = {};
      ((j.query && j.query.normalized) || []).forEach(n => { norm[navn(n.from)] = navn(n.to); });
      const sider = Object.values((j.query && j.query.pages) || {});
      for (const f of del) {
        const want = norm[f.replace(/_/g, ' ')] || f.replace(/_/g, ' ');
        const side = sider.find(p => navn(p.title || '') === want);
        const info = side && side.imageinfo && side.imageinfo[0];
        if (info) ud[f] = adresseCache[bredde + '|' + f] = info.thumburl || info.url;
      }
    }
    return ud;
  }
  const adresseFor = (o, liste) => o && (o.url || liste[o.commons]);

  // ---------- Hylden ----------
  // Alle <canvas data-omslag="serie-id"> på siden får tegnet seriens omslag (bog 1), også dem,
  // der kommer til senere. Lykkes det, får forælderen klassen "tegnet", som skjuler reserveteksten.
  const tegnede = new WeakSet();
  async function fyldHylde(rod) {
    const KAT = root.MonaKatalog;
    if (!KAT || typeof document === 'undefined') return;
    const lærreder = [...(rod || document).querySelectorAll('canvas[data-omslag]')].filter(c => !tegnede.has(c));
    if (!lærreder.length) return;
    lærreder.forEach(c => tegnede.add(c));
    const serier = lærreder.map(c => KAT.SERIER.find(s => s.id === c.dataset.omslag));
    let liste = {};
    try { liste = await adresser(serier.map(s => s && s.omslag), 480); } catch (e) { return; }
    await Promise.all(lærreder.map(async (c, i) => {
      const s = serier[i];
      if (!s) return;
      try {
        const bmp = await hentBillede(adresseFor(s.omslag, liste));
        const bog = (s.boeger || [])[0];
        tegn({ serie: s, bogTitel: bog ? bog.titel : '', nr: bog ? bog.nr : 1, billede: bmp,
          fokusY: s.omslag.fokusY, forskyd: s.omslag.forskyd, bredde: 240 }, c);
        if (c.parentNode) c.parentNode.classList.add('tegnet');
      } catch (e) { /* reserveteksten bliver stående */ }
    }));
  }
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    const start = () => {
      fyldHylde();
      let ventende = false;
      new MutationObserver(() => {
        if (ventende) return;
        ventende = true;
        requestAnimationFrame(() => { ventende = false; fyldHylde(); });
      }).observe(document.body, { childList: true, subtree: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }

  const api = { tegn, hentBillede, somBlob, ombryd, adresser, adresseFor, fyldHylde, BREDDE: B, HOEJDE: H };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MonaOmslag = api;
})(typeof self !== 'undefined' ? self : this);
