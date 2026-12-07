// Kør: node test/batch-test.js
const assert = require('assert'), B = require('../batch.js');
assert.strictEqual(B.pageNumber('12\nTekst'), 12);
assert.strictEqual(B.pageNumber('Tekst\nmere\n– 45 –'), 45);
assert.strictEqual(B.pageNumber('ROMANENS TITEL 13\nTekst'), 13);
assert.strictEqual(B.pageNumber('Kapitel 3\nTekst'), null);
assert.deepStrictEqual(B.sortByPageNumber(['Forside', '3\na', 'uden tal', '1\nb', '2\nc', '6\nd']), { order: [0, 3, 4, 1, 2, 5], numbered: 4, missing: [4, 5] });
assert.deepStrictEqual(B.moveItems([..."abcde"], [3, 4], 1).join(''), 'adebc');
assert.deepStrictEqual(B.moveItems([..."abcde"], [0], 5).join(''), 'bcdea');
// Detektor: stille side → billede; stille igen → intet; bevægelse + ny side → billede
const page = seed => { const t = new Float32Array(B.TW * B.TH); let s = seed; for (let i = 0; i < t.length; i++) { s = (s * 16807) % 2147483647; t[i] = (s % 64) - 32; } t.mean = 180; return t; };
const noisy = (t, k) => { const o = t.map(v => v + (Math.random() - 0.5) * k); o.mean = t.mean; return o; };
const d = B.createDetector(); let now = 0, shots = 0;
const run = (t, ms) => { for (let e = 0; e < ms; e += 200) { now += 200; if (d.feed(noisy(t, 6), now).capture) shots++; } };
const A = page(1), Bp = page(2), hand = page(3);
run(A, 2000); assert.strictEqual(shots, 1);
run(A, 2000); assert.strictEqual(shots, 1);
run(hand, 400); run(Bp, 2000); assert.strictEqual(shots, 2);
run(hand, 400); run(Bp, 2000); assert.strictEqual(shots, 2, 'hånd forbi uden sidevending giver ikke nyt billede');
const dark = page(4); dark.mean = 20; run(hand, 400); assert.strictEqual(d.feed(dark, now += 200).state, 'dark');
assert.deepStrictEqual(B.findDuplicates([{ text: 'det var en mørk og stormfuld nat i byen ved havet' }, { text: 'det var en mørk og stormfuld nat i byen ved havet.' }, { text: 'helt anden tekst om noget andet end det før her' }]), [false, true, false]);
console.log('batch.js: alle tests bestået');
