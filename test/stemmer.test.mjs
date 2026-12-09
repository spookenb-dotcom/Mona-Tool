// Kør: node test/stemmer.test.mjs  (premium-stemmer og smagsprøver af seriebøger, uden netværk)
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as S from '../supabase/functions/_shared/stemmer.js';
import { smagsproeve, find } from '../supabase/boeger.mjs';
const K = createRequire(import.meta.url)('../konto.js');
const Serier = createRequire(import.meta.url)('../serier.js');

// Alle premium-stemmer i appen findes på serveren (undtagen ElevenLabs, som ikke er sat op endnu)
for (const s of K.STEMMER.filter(s => s.premium && s.udbyder === 'Azure Neural')) assert(S.AZURE_STEMMER[s.id], s.id);
// Azure-stemmerne er taget ud af appen (9. dec. 2026, brugerens valg); serveren kender dem stadig.
assert(K.STEMMER.filter(s => s.premium).every(s => /^https:\/\/.+\.mp3$/.test(s.proeve)), 'premium-stemmer har en lydprøve');

// SSML er sikker XML
const x = S.ssml('Rør & <b>ikke</b> "det"\u0001', S.AZURE_STEMMER['azure-christel']);
assert(x.includes('Rør &amp; &lt;b&gt;ikke&lt;/b&gt; &quot;det&quot; '));
assert(x.includes('xml:lang="da-DK"') && x.includes('da-DK-ChristelNeural'));
assert(!x.includes('\u0001'));

// Smagsprøve = kun første kapitel, med forside-oplysninger
const md = '---\nserie: x\ntitel: T\n---\n\n## Kapitel 1\n\nEt.\n\n## Kapitel 2\n\nTo.\n';
assert.strictEqual(smagsproeve(md), '---\nserie: x\ntitel: T\n---\n\n## Kapitel 1\n\nEt.\n');
assert.strictEqual(smagsproeve('## Eneste\n\nTekst.'), '## Eneste\n\nTekst.');
const boeger = find(new URL('../serier', import.meta.url).pathname);
assert(boeger.length >= 14);
for (const { sti, md } of boeger) {
  const hel = Serier.parseBog(md), smag = Serier.parseBog(smagsproeve(md));
  assert.strictEqual(smag.kapitler.length, 1, sti);
  assert.strictEqual(smag.meta.titel, hel.meta.titel, sti);
  assert.deepStrictEqual(smag.kapitler[0], hel.kapitler[0], sti);
}
console.log('stemmer og smagsprøver: alle test ok');
