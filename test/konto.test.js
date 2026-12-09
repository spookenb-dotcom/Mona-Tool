// Kør: node test/konto.test.js
const assert = require('assert');
const K = require('../konto.js');
const KAT = require('../katalog.js');
const dag = 864e5, nu = Date.UTC(2026, 11, 7, 12);

let k = K.nyKonto({ navn: ' Mona ', praeferencer: ['1700tal', 'krimi'], gratisSerie: 'froeknerne-paa-valloe' }, nu);
assert.strictEqual(k.maksHede, 2); assert.strictEqual(k.voksen, false);
assert.strictEqual(k.navn, 'Mona');
assert.strictEqual(K.erPremium(k, nu), false);
assert.strictEqual(K.bogeTilbage(k, nu), 3);
assert(K.harSerie(k, 'froeknerne-paa-valloe', nu));
assert(!K.harSerie(k, 'isens-folk', nu));
assert(K.kanBrugeStemme(k, 'enhed', nu));
assert(!K.kanBrugeStemme(k, 'azure-christel', nu));

// Gratis-grænse og ny måned
for (let i = 0; i < 3; i++) K.registrerBog(k, nu);
assert.strictEqual(K.bogeTilbage(k, nu), 0);
assert.strictEqual(K.bogeTilbage(k, Date.UTC(2027, 0, 2)), 3, 'ny måned nulstiller');

// Premium
K.aktiverPremium(k, 30, nu);
assert(K.erPremium(k, nu + 29 * dag));
assert.strictEqual(K.bogeTilbage(k, nu), Infinity);
assert(K.harSerie(k, 'isens-folk', nu));
k.stemme = 'azure-christel';
K.aktiverPremium(k, 30, nu + dag); // forlænger fra slutdatoen
assert.strictEqual(k.premiumTil, nu + 60 * dag);
K.opsig(k); assert(k.opsagt && K.erPremium(k, nu));
// Udløb: tilbage til gratis og enhedens stemme
K.ryd(k, nu + 61 * dag);
assert.strictEqual(k.plan, 'gratis'); assert.strictEqual(k.stemme, 'enhed'); assert(!k.opsagt);

// Anbefalinger
const DA = KAT.paaSprog('da'), EN = KAT.paaSprog('en');
assert.strictEqual(DA.length, 7); assert.strictEqual(EN.length, 19);
assert.strictEqual(KAT.SERIER[0].lang, 'en', 'engelske serier står først');
const r = KAT.anbefal(DA, ['1700tal', 'krimi', 'humor'], ['isens-folk']);
assert.strictEqual(r[0].id, 'froeknerne-paa-valloe');
assert.strictEqual(r[0].point, 3);
assert(!r.some(s => s.id === 'isens-folk'));
assert.strictEqual(KAT.anbefal(EN, ['1700tal', 'krimi', 'humor'])[0].id, 'spinsters-of-bath');
assert.deepStrictEqual(KAT.anbefal(KAT.SERIER, []).map(s => s.id), KAT.SERIER.map(s => s.id), 'uden emner: katalogets rækkefølge');
// Hede: uden 18+ højst hede 2, selv hvis skyderen står højere
const barn = KAT.anbefal(DA, [], [], { maksHede: 5, voksen: false }).map(s => s.id);
assert.deepStrictEqual(barn, ['breve-fra-skansen', 'froeknerne-paa-valloe', 'isens-folk']);
const NYE_EN = ['tomb-builders-scribe', 'lamps-of-pompeii', 'winter-market', 'house-of-wisdom', 'glass-of-chartres', 'gold-caravan',
  'workshop-via-larga', 'tulip-clerk', 'snow-of-genroku', 'mill-girls-lowell', 'fire-year', 'codebreakers-hut'];
assert.deepStrictEqual(KAT.anbefal(EN, [], [], { maksHede: 5, voksen: false }).map(s => s.id), ['letters-from-scutari', 'spinsters-of-bath', 'the-long-night', ...NYE_EN]);
for (const [liste, h3, h5, h0] of [[DA, 5, 7, 2], [EN, 17, 19, 3]]) {
  assert.strictEqual(KAT.anbefal(liste, [], [], { maksHede: 3, voksen: true }).length, h3);
  assert.strictEqual(KAT.anbefal(liste, [], [], { maksHede: 5, voksen: true }).length, h5);
  assert.strictEqual(KAT.anbefal(liste, [], [], { maksHede: 0, voksen: true }).length, h0);
}
// Alle serier har et omslagsbillede (Commons-navn eller adresse).
KAT.SERIER.forEach(s => assert(s.omslag && (s.omslag.commons || s.omslag.url), 'omslag mangler: ' + s.id));
assert.strictEqual(KAT.ordNavn('kyst', 'en'), 'Coast'); assert.strictEqual(KAT.ordNavn('kyst'), 'Kyst');
assert.strictEqual(KAT.HEDE_EN.length, KAT.HEDE.length);
KAT.NOEGLEORD.forEach(n => assert(n.navnEn, 'engelsk navn mangler: ' + n.id));
const ids = new Set(KAT.NOEGLEORD.map(n => n.id));
[...KAT.SERIER, ...KAT.KLASSIKERE].forEach(e => e.noegleord.forEach(n => assert(ids.has(n), 'ukendt nøgleord ' + n)));
KAT.NOEGLEORD.forEach(n => assert(KAT.GRUPPER.some(g => g.id === n.gruppe)));
console.log('konto: alle test ok');
