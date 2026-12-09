// Mona – novelleserierne: læser en bog (markdown i serier/<serie>/bogN.md), henter dens
// historiske billeder fra Wikimedia Commons og bygger en EPUB med billeder, billedtekster og
// faktabokse. EPUB'en gemmes i biblioteket på enheden og åbnes i læseren (laeser.html), som også
// kan læse den højt med enhedens stemme.
// Virker i browseren (window.MonaSerier) og i Node (module.exports) til test.
(function (root) {
  'use strict';

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // *kursiv* og **fed** i en tekstlinje (resten escapes)
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
  const ren = s => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1');

  // ---------- Sprog ----------
  // Bøger har "lang: en" eller "lang: da" (standard) i forhovedet; EPUB'ens faste tekster følger det.
  const TEKST = {
    da: { fakta: 'Historiske noter', hede: n => `Hede ${n} af 5`, kilder: 'Billeder og kilder', kilde: 'Kilde:', indhold: 'Indhold',
      slut: 'Smagsprøven slutter her', billede: 'Billede:', forside: 'Forside', uden: 'Uden titel', smag: 'smagsprøve',
      slutnote: (bog, serie) => `Det var første kapitel af ${bog}. Hele serien ${serie} kan læses med Premium, eller vælges som din gratis serie.` },
    en: { fakta: 'Historical Notes', hede: n => `Heat ${n} of 5`, kilder: 'Pictures and sources', kilde: 'Source:', indhold: 'Contents',
      slut: 'The sample ends here', billede: 'Picture:', forside: 'Cover', uden: 'Untitled', smag: 'sample',
      slutnote: (bog, serie) => `That was the first chapter of ${bog}. The whole ${serie} series is included with Premium, or you can pick it as your free series.` },
  };
  const sprogTekst = lang => TEKST[lang] || TEKST.da;

  // ---------- Bogformat ----------
  // ---\nnøgle: værdi\n---   derefter "## Kapiteltitel", afsnit adskilt af tomme linjer,
  // "![billed-id]" for et billede og "> ..." for en faktaboks.
  function parseBog(md) {
    const meta = {};
    let tekst = md.replace(/\r\n?/g, '\n');
    const fm = tekst.match(/^---\n([\s\S]*?)\n---\n/);
    if (fm) {
      fm[1].split('\n').forEach(l => { const m = l.match(/^(\w+):\s*(.*)$/); if (m) meta[m[1]] = m[2].trim(); });
      tekst = tekst.slice(fm[0].length);
    }
    const kapitler = [];
    let kap = null;
    for (const blok of tekst.split(/\n\s*\n/)) {
      const b = blok.trim();
      if (!b) continue;
      const h = b.match(/^##\s+(.+)$/m);
      if (h && b.startsWith('##')) { kap = { titel: h[1].trim(), dele: [] }; kapitler.push(kap); continue; }
      if (!kap) continue;
      const bil = b.match(/^!\[([\w-]+)\]$/);
      if (bil) { kap.dele.push({ type: 'billede', id: bil[1] }); continue; }
      if (b.split('\n').every(l => l.startsWith('>'))) {
        const linjer = b.split('\n').map(l => l.replace(/^>\s?/, ''));
        const afsnit = linjer.join('\n').split(/\n\s*\n/).map(s => s.replace(/\n/g, ' ').trim()).filter(Boolean);
        let titel = sprogTekst(meta.lang).fakta;
        const t = afsnit[0] && afsnit[0].match(/^\*\*(.+)\*\*$/);
        if (t) { titel = t[1]; afsnit.shift(); }
        kap.dele.push({ type: 'fakta', titel, afsnit });
        continue;
      }
      kap.dele.push({ type: 'afsnit', tekst: b.replace(/\n/g, ' ') });
    }
    return { meta, kapitler };
  }

  function billedIder(bog) {
    const ider = new Set();
    if (bog.meta.omslag) ider.add(bog.meta.omslag);
    bog.kapitler.forEach(k => k.dele.forEach(d => { if (d.type === 'billede') ider.add(d.id); }));
    return [...ider];
  }

  // ---------- EPUB ----------
  function xhtml(titel, krop, lang) {
    lang = TEKST[lang] ? lang : 'da';
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}">
<head><meta charset="UTF-8"/><title>${esc(titel)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${krop}
</body>
</html>`;
  }
  const CSS = `body{font-family:serif;line-height:1.55;margin:0 5%}
h1{text-align:center;margin:1.6em 0 1em;font-size:1.5em}
p{text-indent:1.4em;margin:0;text-align:justify}
h1+p,figure+p,aside+p{text-indent:0}
figure{margin:1.4em 0;text-align:center;page-break-inside:avoid}
figure img{max-width:100%;max-height:70vh}
figcaption{font-size:.85em;font-style:italic;color:#444;margin-top:.4em;text-align:left;text-indent:0}
aside.fakta{margin:1.6em 0;padding:.8em 1em;border:1px solid #e8c3cf;border-radius:6px;background:#fbeef2}
aside.fakta h2{font-size:1em;margin:0 0 .4em;text-transform:uppercase;letter-spacing:.05em;color:#64223a}
aside.fakta p{text-indent:0;margin:0 0 .5em;text-align:left;font-size:.92em}
.titelside{text-align:center;margin-top:25%}
.titelside p{text-indent:0;text-align:center}
.titelside .serie{font-variant:small-caps;letter-spacing:.08em}
.titelside .hede{font-size:.85em;color:#555;margin-top:2em}
.omslag{text-align:center;margin:0;padding:0}
.omslag img{max-width:100%;max-height:100%}
.kilder p{text-indent:0;margin:0 0 .8em;text-align:left;font-size:.9em}`;

  // bog: parseBog-resultat. billeder: {id: {data: Uint8Array|Blob, type, tekst, side}} (manglende billeder springes over)
  // valg: {kunKapitler: n, slutnote: tekst, titel}
  async function byggEpub(bog, billeder, JSZip, valg) {
    valg = valg || {};
    const m = bog.meta;
    const lang = TEKST[m.lang] ? m.lang : 'da', T = TEKST[lang];
    const titel = valg.titel || m.titel || T.uden;
    const zip = new JSZip();
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`);
    zip.file('OEBPS/style.css', CSS);
    const manifest = ['<item id="css" href="style.css" media-type="text/css"/>'];
    const spine = [], nav = [], ncx = [];
    const brugt = [];
    const filnavn = {};
    for (const [id, b] of Object.entries(billeder || {})) {
      if (!b || !b.data) continue;
      const ext = /png/.test(b.type) ? 'png' : 'jpg';
      filnavn[id] = `billeder/${id}.${ext}`;
      zip.file('OEBPS/' + filnavn[id], b.data);
      manifest.push(`<item id="b-${id}" href="${filnavn[id]}" media-type="image/${ext === 'png' ? 'png' : 'jpeg'}"${id === m.omslag ? ' properties="cover-image"' : ''}/>`);
    }
    const side = (id, fil, titelTekst, krop, iToc) => {
      zip.file('OEBPS/' + fil, xhtml(titelTekst, krop, lang));
      manifest.push(`<item id="${id}" href="${fil}" media-type="application/xhtml+xml"/>`);
      spine.push(`<itemref idref="${id}"/>`);
      if (iToc) {
        nav.push(`<li><a href="${fil}">${esc(titelTekst)}</a></li>`);
        ncx.push(`<navPoint id="np-${id}" playOrder="${ncx.length + 1}"><navLabel><text>${esc(titelTekst)}</text></navLabel><content src="${fil}"/></navPoint>`);
      }
    };
    if (m.omslag && filnavn[m.omslag]) {
      side('omslag', 'omslag.xhtml', titel, `<div class="omslag"><img src="${filnavn[m.omslag]}" alt="${esc(billeder[m.omslag].tekst || T.forside)}"/></div>`, false);
      brugt.push(m.omslag);
    }
    const hede = m.hede != null && m.hede !== '' ? `<p class="hede">${esc(T.hede(m.hede))}</p>` : '';
    side('titel', 'titel.xhtml', titel, `<div class="titelside">${m.undertitel ? `<p class="serie">${esc(m.undertitel)}</p>` : ''}<h1>${esc(titel)}</h1><p>${esc(m.forfatter || '')}</p>${hede}</div>`, false);

    const kapitler = valg.kunKapitler ? bog.kapitler.slice(0, valg.kunKapitler) : bog.kapitler;
    kapitler.forEach((k, i) => {
      const dele = k.dele.map(d => {
        if (d.type === 'afsnit') return `<p>${inline(d.tekst)}</p>`;
        if (d.type === 'fakta') return `<aside class="fakta"><h2>${esc(d.titel)}</h2>${d.afsnit.map(a => `<p>${inline(a)}</p>`).join('')}</aside>`;
        const b = billeder && billeder[d.id];
        if (!b) return '';
        if (!brugt.includes(d.id)) brugt.push(d.id);
        if (!filnavn[d.id]) return `<p class="hint"><em>${T.billede} ${esc(b.tekst || '')}</em></p>`;
        return `<figure><img src="${filnavn[d.id]}" alt="${esc(b.tekst || '')}"/><figcaption>${esc(b.tekst || '')}</figcaption></figure>`;
      }).join('\n');
      side('k' + (i + 1), `kapitel${i + 1}.xhtml`, k.titel, `<section epub:type="chapter"><h1>${esc(k.titel)}</h1>\n${dele}</section>`, true);
    });
    if (valg.slutnote) side('slut', 'slut.xhtml', T.slut, `<h1>${esc(T.slut)}</h1><p>${esc(valg.slutnote)}</p>`, true);
    if (brugt.length) {
      const liste = brugt.map(id => billeder[id]).filter(Boolean)
        .map(b => `<p>${esc(b.tekst || '')}${b.side ? ` ${T.kilde} ${esc(b.side)}` : ''}</p>`).join('\n');
      side('kilder', 'billedkilder.xhtml', T.kilder, `<section class="kilder"><h1>${esc(T.kilder)}</h1>\n${liste}</section>`, true);
    }
    zip.file('OEBPS/nav.xhtml', xhtml(T.indhold, `<nav epub:type="toc" id="toc"><h1>${esc(T.indhold)}</h1><ol>\n${nav.join('\n')}\n</ol></nav>`, lang));
    manifest.push('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>');
    const uid = 'urn:mona-tool:' + (m.serie || 'serie') + ':' + (m.bog || '1') + (valg.kunKapitler ? ':smagsproeve' : '');
    zip.file('OEBPS/toc.ncx', `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${uid}"/></head>
<docTitle><text>${esc(titel)}</text></docTitle>
<navMap>${ncx.join('')}</navMap>
</ncx>`);
    manifest.push('<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>');
    const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${uid}</dc:identifier>
<dc:title>${esc(titel)}</dc:title>
<dc:creator>${esc(m.forfatter || 'Mona')}</dc:creator>
<dc:language>${lang}</dc:language>
<meta property="dcterms:modified">${modified}</meta>
${m.omslag && filnavn[m.omslag] ? '<meta name="cover" content="b-' + m.omslag + '"/>' : ''}
</metadata>
<manifest>
${manifest.join('\n')}
</manifest>
<spine toc="ncx">
${spine.join('\n')}
</spine>
</package>`);
    return zip.generateAsync({ type: valg.ud || 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
  }

  // ---------- Browser: hent, byg, gem, åbn ----------
  // Billeder gøres til JPEG på højst 1200 px, så e-bogen ikke bliver unødigt stor.
  async function hentBillede(url) {
    const r = await fetch(url, { mode: 'cors' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const blob = await r.blob();
    try {
      const bmp = await createImageBitmap(blob);
      const s = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height);
      const jpg = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
      if (jpg) return { data: new Uint8Array(await jpg.arrayBuffer()), type: 'image/jpeg' };
    } catch (e) { /* brug originalen */ }
    return { data: new Uint8Array(await blob.arrayBuffer()), type: blob.type || 'image/jpeg' };
  }

  // Billeder angivet med et Commons-filnavn slås op i Commons' API (tillader CORS med origin=*),
  // som giver en adresse på en udgave med højst 960 px bredde. Billeder med "url" bruges direkte.
  async function findAdresser(liste, ider) {
    const mangler = ider.filter(id => liste[id] && !liste[id].url && liste[id].commons);
    for (let i = 0; i < mangler.length; i += 40) {
      const del = mangler.slice(i, i + 40);
      const titler = del.map(id => 'File:' + liste[id].commons);
      const api = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url&iiurlwidth=960&titles=' +
        encodeURIComponent(titler.join('|'));
      const j = await (await fetch(api)).json();
      const navn = t => t.replace(/^File:/, '').replace(/_/g, ' ');
      const norm = {};
      ((j.query && j.query.normalized) || []).forEach(n => { norm[navn(n.from)] = navn(n.to); });
      const sider = Object.values((j.query && j.query.pages) || {});
      for (const id of del) {
        const want = norm[liste[id].commons.replace(/_/g, ' ')] || liste[id].commons.replace(/_/g, ' ');
        const side = sider.find(p => navn(p.title || '') === want);
        const info = side && side.imageinfo && side.imageinfo[0];
        if (info) {
          liste[id].url = info.thumburl || info.url;
          liste[id].side = liste[id].side || info.descriptionurl;
        }
      }
    }
  }

  function bogTitel(serie, nr, bog, smagsproeve) {
    const T = sprogTekst(serie.lang);
    return `${serie.titel} ${nr} – ${bog.meta.titel || T.uden}${smagsproeve ? ` (${T.smag})` : ''}`;
  }

  // Med server (config.js udfyldt) hentes bøgerne fra Supabase, hvor hele bøger kræver adgang.
  // I prototypen hentes de som filer fra serier/ (de er offentlige, se OPSAETNING.md "Før lancering").
  async function hentTekst(info, smagsproeve, T) {
    const S = root.MonaServer;
    if (S && S.aktiv && /^serier\//.test(info.kilde)) return S.hentBog(info.kilde.replace(/^serier\//, ''), smagsproeve);
    const r = await fetch(info.kilde, { cache: 'no-cache' });
    if (!r.ok) throw new Error(T('Kunne ikke hente bogen ({s})', { s: r.status }));
    return r.text();
  }

  // serie: katalog-serie med boeger:[{nr, titel, kilde}]. status(tekst) viser fremdrift.
  // Returnerer bogens id i biblioteket.
  async function aabn(serie, nr, { smagsproeve = false, status = () => {} } = {}) {
    const info = (serie.boeger || []).find(b => b.nr === nr);
    if (!info) throw new Error('Bogen findes ikke endnu');
    const Lib = root.MonaLib;
    const titelUdenHentning = bogTitel(serie, nr, { meta: { titel: info.titel } }, smagsproeve);
    const findes = await Lib.findByTitle(titelUdenHentning);
    const marker = async b => { if (b.serie !== serie.id) { Object.assign(b, { serie: serie.id, nr, smag: !!smagsproeve }); await Lib.put(b); } return b.id; };
    if (findes && findes.epub) return marker(findes);

    const T = root.T || ((s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s)); // appens sprog (i18n.js)
    status(T('Henter bogen …'));
    const bog = parseBog(await hentTekst(info, smagsproeve, T));
    const mappe = info.kilde.replace(/[^/]+$/, '');
    const liste = await (await fetch(mappe + 'billeder.json', { cache: 'no-cache' })).json();
    // Omslaget tegnes af omslag.js ud fra seriens omslagsbillede (katalogets serie.omslag) med titlerne på.
    const O = root.MonaOmslag, forside = serie.omslag && (serie.omslag.commons || serie.omslag.url) && O ? serie.omslag : null;
    if (forside) {
      const kilde = Object.values(liste).find(x => (forside.commons && x.commons === forside.commons) || (forside.url && x.url === forside.url));
      liste._forside = Object.assign({ tekst: kilde ? kilde.tekst : sprogTekst(serie.lang).forside + ': ' + (forside.commons || '') }, forside);
    }
    const ider = billedIder(bog).filter(id => liste[id]).concat(forside ? ['_forside'] : []);
    ider.forEach(id => { const x = liste[id]; if (x.commons && !x.side) x.side = 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(x.commons.replace(/ /g, '_')); });
    try { await findAdresser(liste, ider); } catch (e) { console.warn('Commons-opslag fejlede', e); }
    const billeder = {};
    let n = 0, fejl = 0;
    for (const id of ider) {
      status(T('Henter historiske billeder ({n} af {k}) …', { n: ++n, k: ider.length }));
      try {
        if (!liste[id].url) throw new Error('ingen adresse');
        billeder[id] = Object.assign({}, liste[id], await hentBillede(liste[id].url));
      }
      catch (e) { fejl++; billeder[id] = Object.assign({ data: null }, liste[id]); console.warn('Billede mangler', id, e); }
    }
    if (forside && billeder._forside && billeder._forside.data) {
      try {
        const bmp = await createImageBitmap(new Blob([billeder._forside.data], { type: billeder._forside.type }));
        const blob = await O.somBlob({ serie, bogTitel: bog.meta.titel || info.titel, nr, billede: bmp, fokusY: forside.fokusY, forskyd: forside.forskyd, sprog: bog.meta.lang || serie.lang });
        billeder._forside = Object.assign({}, billeder._forside, { data: new Uint8Array(await blob.arrayBuffer()), type: 'image/jpeg' });
        const gammelt = bog.meta.omslag;
        bog.meta.omslag = '_forside';
        if (gammelt && !billedIder(bog).includes(gammelt)) delete billeder[gammelt]; // kun brugt som forside før
      } catch (e) { console.warn('Omslaget kunne ikke tegnes', e); }
    }
    if (bog.meta.omslag !== '_forside') delete billeder._forside;
    status(T('Laver e-bogen …'));
    const titel = bogTitel(serie, nr, bog, smagsproeve);
    const epub = await byggEpub(bog, billeder, root.JSZip, smagsproeve
      ? { titel, kunKapitler: 1, slutnote: sprogTekst(bog.meta.lang || serie.lang).slutnote(bog.meta.titel, serie.titel) }
      : { titel });
    const omslag = bog.meta.omslag && billeder[bog.meta.omslag] && billeder[bog.meta.omslag].data
      ? new Blob([billeder[bog.meta.omslag].data], { type: billeder[bog.meta.omslag].type }) : null;
    const b = await Lib.saveEpub({ title: titel, author: bog.meta.forfatter || 'Mona', epub, cover: omslag });
    if (fejl) status(T('{n} billede(r) kunne ikke hentes. Bogen er gemt uden dem.', { n: fejl }));
    return marker(b);
  }

  const api = { TEKST, parseBog, billedIder, byggEpub, hentBillede, findAdresser, aabn, bogTitel, inline, ren };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MonaSerier = api;
})(typeof window !== 'undefined' ? window : globalThis);
