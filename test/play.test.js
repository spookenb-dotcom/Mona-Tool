// Kør: node test/play.test.js  (Google Play-udgaven: højst hede 3)
const assert = require('assert');
globalThis.localStorage = { getItem: k => (k === 'monaPlayTest' ? '1' : null) };
const KAT = require('../katalog.js');
assert.strictEqual(KAT.PLAY, true);
assert.strictEqual(KAT.MAKS_HEDE, 3);
assert(KAT.SERIER.length > 0);
assert(KAT.SERIER.every(s => s.hede[1] <= 3), 'ingen serie over hede 3 i Play-udgaven');
assert.strictEqual(KAT.passerHede({ hede: [4, 4] }, 5, true), false);
assert.strictEqual(KAT.passerHede({ hede: [3, 3] }, 5, true), true);
console.log('play: alle test ok');
