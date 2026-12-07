// Test af OCR-efterbehandling og kapitler. Kør: node test/ocrtext.test.js
'use strict';
const assert = require('assert');
const T = require('../ocrtext.js'), E = require('../epub.js');
let ok = 0; const t = (name, fn) => { fn(); ok++; console.log('✓', name); };
const lex = new T.Lexicon(); ['fjorden', 'sofaen', 'øen'].forEach(w => lex.add(w, 3));

t('typiske danske OCR-fejl rettes', () => {
  assert.strictEqual(T.correctToken('1å', 82, lex, 'dan'), 'lå');
  assert.strictEqual(T.correctToken('pa', 70, lex, 'dan'), 'på');
  assert.strictEqual(T.correctToken('sä', 80, lex, 'dan'), 'så');
  assert.strictEqual(T.correctToken('f0r', 80, lex, 'dan'), 'før');
  assert.strictEqual(T.correctToken('een', 73, lex, 'dan'), 'øen');
  assert.strictEqual(T.correctToken('sofæn', 67, lex, 'dan'), 'sofaen');
  assert.strictEqual(T.correctToken('FJORSEN', 45, lex, 'dan'), 'FJORDEN');
});
t('sikre og ukendte ord får lov at stå', () => {
  assert.strictEqual(T.correctToken('hen', 80, lex, 'dan'), 'hen');
  assert.strictEqual(T.correctToken('Søren', 95, lex, 'dan'), 'Søren');
  assert.strictEqual(T.correctToken('Göran', 96, lex, 'dan'), 'Göran');
  assert.strictEqual(T.correctToken('1950', 60, lex, 'dan'), '1950');
});
t('tegn og ligaturer', () => {
  assert.strictEqual(T.fixChars('| ﬁnde ud af det ,sagde han'), 'finde ud af det ,sagde han');
  assert.strictEqual(T.fixChars('han kom , og gik .'), 'han kom, og gik.');
  assert.strictEqual(T.fixChars('<<Hej>>'), '«Hej»');
});
t('kapiteltitler', () => {
  assert.strictEqual(T.makeTitle(['KAPITEL 1', 'HUSET VED VANDET']), 'Kapitel 1: Huset ved vandet');
  assert.strictEqual(T.makeTitle(['KAPITEL I']), 'Kapitel 1');
  assert.strictEqual(T.makeTitle(['III']), 'Kapitel 3');
  assert.strictEqual(T.makeTitle(['2', 'Brevene']), 'Kapitel 2: Brevene');
  assert.strictEqual(T.makeTitle(['Kapitel tre']), 'Kapitel tre');
  assert.strictEqual(T.makeTitle(['FØRSTE DEL']), 'Første del');
  assert.strictEqual(T.makeTitle(['Prolog']), 'Prolog');
});

// Byg en side af linjer: [tekst, y, x0, x1, højde]
const W = 1400, H = 2100;
const page = rows => ({ width: W, height: H, lines: rows.map(([text, y, x0 = 150, x1 = 1250, h = 50]) => ({ text, x0, x1, y0: y, y1: y + h, conf: 95 })) });
const body = (y0, n, first = 'som langsomt lettede, mens hun så på. Hun besluttede at gå') =>
  Array.from({ length: n }, (_, i) => [i ? 'en tur langs stranden, før hun gik i gang med at gøre rent og' : first, y0 + i * 64]);

t('sidetal, sidehoveder og kapitler findes ud fra placering', () => {
  const pages = [
    page([['KAPITEL 1', 530, 560, 840], ['Huset ved vandet', 630, 520, 880], ...body(770, 15), ['7', 1976, 690, 710, 20]]),
    page([['SOMMEREN VED FJORDEN', 84, 520, 880, 24], ...body(140, 20), ['8', 1976, 690, 710, 20]]),
    page([['Huset ved vandet', 84, 560, 840, 24], ...body(140, 20), ['9', 1976, 690, 710, 20]]),
    page([['10   SOMMEREN VED FJORDEN', 84, 150, 1250, 24], ...body(160, 20)]),
  ];
  const r = T.finishBook(pages, { lang: 'dan' });
  assert.deepStrictEqual(r.map(x => x.chapter && x.chapter.title), ['Kapitel 1: Huset ved vandet', null, null, null]);
  assert.deepStrictEqual(r[0].removed.map(x => x.text), ['7']);
  assert.deepStrictEqual(r[1].removed.map(x => x.text), ['SOMMEREN VED FJORDEN', '8']);
  assert.deepStrictEqual(r[2].removed.map(x => x.text), ['Huset ved vandet', '9']);
  assert.deepStrictEqual(r[3].removed.map(x => x.text), ['10 SOMMEREN VED FJORDEN']);
  r.forEach(x => assert(!/SOMMEREN|^\d+$/m.test(x.text)));
  const ch = E.buildChapters(r.map((x, i) => ({ text: x.text, chapter: !!x.chapter, chapterTitle: x.chapter ? x.chapter.title : null })), {});
  assert.strictEqual(ch.length, 1);
  assert(/^som langsomt/.test(ch[0].paragraphs[0]), 'overskriften må ikke stå i teksten');
});
t('almindelig side uden sidehoved røres ikke', () => {
  // kort slutlinje øverst (afsnit, der slutter), derefter nyt afsnit med indrykning
  const p = page([['ner.', 140, 150, 260], ['Hun gik ud i køkkenet og satte vand over til kaffe, mens hun', 204, 200, 1250], ...body(268, 18).map(([s, y]) => [s, y])]);
  const r = T.finishBook([p], { lang: 'dan' });
  assert.deepStrictEqual(r[0].removed, []);
  assert.strictEqual(r[0].chapter, null);
  assert(/^ner\./.test(r[0].text));
});
t('stor bogstav midt i sætning efter linjeskift', () => {
  const p = page([['og jeg har tid nok, sagde han og gik tilbage op ad stien mod det', 300], ['Og så var der ikke mere at sige om den sag, tænkte hun stille', 364], ...body(428, 10)]);
  const r = T.finishBook([p], { lang: 'dan' });
  assert(/det og så var/.test(r[0].text.replace(/\n/g, ' ')), r[0].text);
});
t('eksport: gentagne sidehoveder og sidetal i ren tekst fjernes', () => {
  const pages = [
    { text: 'Kapitel 1\n\nDet var først i juni, da Mona kom.\nHun havde ikke været der.\n\n7', chapter: true, chapterTitle: 'Kapitel 1' },
    { text: 'SOMMEREN VED FJORDEN\nsom langsomt lettede.\nEn ny linje her\nog mere tekst.\n– 8 –', chapter: false },
    { text: '9 SOMMEREN VED FJORDEN\nHun gik hjem.\nOg sov længe\npå sofaen.\nxii', chapter: false },
  ];
  const ch = E.buildChapters(pages, {});
  const all = ch[0].paragraphs.join(' ');
  assert(!/SOMMEREN|– 8 –|xii|\b7\b/.test(all), all);
  assert.strictEqual(ch[0].title, 'Kapitel 1');
  assert(/^Det var først/.test(ch[0].paragraphs[0]));
});
console.log(`\n${ok} test bestået`);
