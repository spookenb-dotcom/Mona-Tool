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
      assert.ok(bog.kapitler.length >= 6, 'mindst 6 kapitler');
      const liste = JSON.parse(fs.readFileSync(path.join(__dirname, '..', path.dirname(info.kilde), 'billeder.json'), 'utf8'));
      for (const id of S.billedIder(bog)) {
        assert.ok(liste[id], 'billede mangler i billeder.json: ' + id);
        assert.match(liste[id].url, /^https:\/\/(thumb|upload)\.wikimedia\.org\//);
        assert.match(liste[id].tekst, /ophavsret/i, 'billedtekst skal nævne licens: ' + id);
      }
      bog.kapitler.slice(0, 6).forEach(k => assert.ok(k.dele.some(d => d.type === 'fakta'), 'faktaboks mangler i ' + k.titel));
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
        assert.match(k1, /<figure><img src="billeder\/deltagerne-1906\.png"/);
        assert.match(k1, /<aside class="fakta"><h2>Sådan var det<\/h2>/);
        assert.match(k1, /<em>Danmark<\/em>/);
        assert.ok(zip.file('OEBPS/billedkilder.xhtml'), 'billedkilder-side');
        if (!smag) fs.writeFileSync('/tmp/isens-folk-1-test.epub', buf);
      }
      const ord = bog.kapitler.flatMap(k => k.dele).filter(d => d.type === 'afsnit').map(d => d.tekst).join(' ').split(/\s+/).length;
      console.log(`ok: ${serie.titel} ${info.nr} – ${info.titel}: ${bog.kapitler.length} kapitler, ${ord} ord, ${S.billedIder(bog).length} billeder`);
    }
  }
})().catch(e => { console.error(e); process.exit(1); });
