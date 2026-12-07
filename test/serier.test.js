// Test af novelleserierne: bogfilen kan læses, alle billeder findes, og EPUB'en er gyldig.
// Kør: NODE_PATH=<mappe med jszip> node test/serier.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const S = require('../serier.js');
const KAT = require('../katalog.js');
const JSZip = require('jszip');

(async () => {
  for (const serie of KAT.SERIER.filter(s => (s.boeger || []).length)) {
    for (const info of serie.boeger) {
      const md = fs.readFileSync(path.join(__dirname, '..', info.kilde), 'utf8');
      const bog = S.parseBog(md);
      assert.strictEqual(bog.meta.titel, info.titel, 'titel i katalog og bog skal stemme');
      assert.ok(bog.kapitler.length >= 5, 'mindst 5 kapitler');
      const liste = JSON.parse(fs.readFileSync(path.join(__dirname, '..', path.dirname(info.kilde), 'billeder.json'), 'utf8'));
      for (const id of S.billedIder(bog)) {
        assert.ok(liste[id], 'billede mangler i billeder.json: ' + id);
        assert.ok(/^https:\/\/(thumb|upload)\.wikimedia\.org\//.test(liste[id].url || '') || liste[id].commons, 'billede skal have url eller commons-navn: ' + id);
        assert.match(liste[id].tekst, serie.lang === 'en' ? /copyright|licen[cs]e|public domain/i : /ophavsret|licens/i, 'billedtekst skal nævne licens: ' + id);
      }
      assert.strictEqual(bog.meta.lang || 'da', serie.lang || 'da', 'bogens sprog skal svare til seriens');
      bog.kapitler.filter(k => /^(Kapitel|Chapter)/.test(k.titel)).forEach(k => assert.ok(k.dele.some(d => d.type === 'fakta'), 'faktaboks mangler i ' + k.titel));
      // Byg med et lille testbillede i stedet for de rigtige
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
      const billeder = {};
      for (const id of S.billedIder(bog)) billeder[id] = Object.assign({ data: png, type: 'image/png' }, liste[id]);
      for (const smag of [false, true]) {
        const buf = await S.byggEpub(bog, billeder, JSZip, { ud: 'nodebuffer', titel: 'Test', kunKapitler: smag ? 1 : 0, slutnote: smag ? 'Slut' : '' });
        const zip = await JSZip.loadAsync(buf);
        assert.strictEqual(Object.keys(zip.files)[0], 'mimetype');
        const opf = await zip.file('OEBPS/content.opf').async('string');
        assert.match(opf, /properties="cover-image"/);
        const kap = Object.keys(zip.files).filter(f => /kapitel\d+\.xhtml$/.test(f));
        assert.strictEqual(kap.length, smag ? 1 : bog.kapitler.length);
        const k1 = await zip.file('OEBPS/kapitel1.xhtml').async('string');
        assert.match(k1, /<figure><img src="billeder\/[\w-]+\.png"/);
        assert.ok(k1.includes(`<aside class="fakta"><h2>${S.TEKST[serie.lang || 'da'].fakta}</h2>`), 'faktaboks med standardtitel');
        assert.ok(opf.includes(`<dc:language>${serie.lang || 'da'}</dc:language>`), 'sprog i OPF');

        assert.ok(zip.file('OEBPS/billedkilder.xhtml'), 'billedkilder-side');
        if (!smag) fs.writeFileSync('/tmp/' + serie.id + '-1-test.epub', buf);
        assert.match(opf, /<dc:title>/);
        assert.strictEqual(String(bog.meta.hede), String(serie.hede[0] === serie.hede[1] ? serie.hede[0] : bog.meta.hede));
        assert.ok(Number(bog.meta.hede) >= serie.hede[0] && Number(bog.meta.hede) <= serie.hede[1], 'bogens hede skal ligge i seriens interval');
      }
      const ord = bog.kapitler.flatMap(k => k.dele).filter(d => d.type === 'afsnit').map(d => d.tekst).join(' ').split(/\s+/).length;
      console.log(`ok: ${serie.titel} ${info.nr} – ${info.titel}: ${bog.kapitler.length} kapitler, ${ord} ord, ${S.billedIder(bog).length} billeder`);
    }
  }
})().catch(e => { console.error(e); process.exit(1); });
