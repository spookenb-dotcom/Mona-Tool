// Kør: node test/konto.test.js
const assert = require('assert');
const K = require('../konto.js');
const KAT = require('../katalog.js');
const dag = 864e5, nu = Date.UTC(2026, 11, 7, 12);

let k = K.nyKonto({ navn: ' Mona ', praeferencer: ['middelalder', 'krimi'], gratisSerie: 'klosterets-hemmelighed' }, nu);
assert.strictEqual(k.navn, 'Mona');
assert.strictEqual(K.erPremium(k, nu), false);
assert.strictEqual(K.bogeTilbage(k, nu), 3);
assert(K.harSerie(k, 'klosterets-hemmelighed', nu));
assert(!K.harSerie(k, 'nordens-vinter', nu));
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
assert(K.harSerie(k, 'nordens-vinter', nu));
k.stemme = 'azure-christel';
K.aktiverPremium(k, 30, nu + dag); // forlænger fra slutdatoen
assert.strictEqual(k.premiumTil, nu + 60 * dag);
K.opsig(k); assert(k.opsagt && K.erPremium(k, nu));
// Udløb: tilbage til gratis og enhedens stemme
K.ryd(k, nu + 61 * dag);
assert.strictEqual(k.plan, 'gratis'); assert.strictEqual(k.stemme, 'enhed'); assert(!k.opsagt);

// Anbefalinger
const r = KAT.anbefal(KAT.SERIER, ['middelalder', 'krimi', 'overtro'], ['nordens-vinter']);
assert.strictEqual(r[0].id, 'klosterets-hemmelighed');
assert.strictEqual(r[0].point, 3);
assert(!r.some(s => s.id === 'nordens-vinter'));
assert.deepStrictEqual(KAT.anbefal(KAT.SERIER, []).map(s => s.id), KAT.SERIER.map(s => s.id), 'uden emner: katalogets rækkefølge');
const ids = new Set(KAT.NOEGLEORD.map(n => n.id));
[...KAT.SERIER, ...KAT.KLASSIKERE].forEach(e => e.noegleord.forEach(n => assert(ids.has(n), 'ukendt nøgleord ' + n)));
console.log('konto: alle test ok');
