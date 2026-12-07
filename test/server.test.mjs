// Kør: node test/server.test.mjs  (forretningslogik for login og betaling, uden netværk)
import assert from 'node:assert';
import { createRequire } from 'node:module';
import * as R from '../supabase/functions/_shared/regler.js';
const K = createRequire(import.meta.url)('../konto.js');

const nu = Date.UTC(2026, 11, 7, 12), s = ms => Math.floor(ms / 1000), dag = 864e5;

// Periodens slut: ny API (på linjerne) og gammel (på abonnementet)
assert.strictEqual(R.periodeSlut({ items: { data: [{ current_period_end: 100 }, { current_period_end: 200 }] } }), 200);
assert.strictEqual(R.periodeSlut({ current_period_end: 300, items: { data: [] } }), 300);
assert.strictEqual(R.periodeSlut({}), null);

// Abonnement -> adgang
const sub = { id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, cancel_at: null,
  items: { data: [{ current_period_end: s(nu + 30 * dag) }] } };
let a = R.adgangFraAbonnement(sub);
assert.strictEqual(a.abonnement_til, new Date(s(nu + 30 * dag) * 1000).toISOString());
assert.strictEqual(a.opsagt, false); assert.strictEqual(a.stripe_customer_id, 'cus_1');
assert.strictEqual(R.adgangFraAbonnement({ ...sub, cancel_at: s(nu + 30 * dag) }).opsagt, true, 'portalen bruger cancel_at');
assert.strictEqual(R.adgangFraAbonnement({ ...sub, status: 'past_due' }).abonnement_til !== null, true, 'past_due beholder adgang');
for (const st of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired']) {
  const x = R.adgangFraAbonnement({ ...sub, status: st });
  assert.strictEqual(x.abonnement_til, null, st); assert.strictEqual(x.opsagt, false);
}

// Premium og køb
assert(R.erPremium(a, nu)); assert(!R.erPremium(a, nu + 31 * dag));
assert(R.erPremium({ aarskort_til: new Date(nu + dag).toISOString() }, nu));
assert(!R.erPremium(null));
assert.strictEqual(R.kanKoebe('maaned', null, nu), null);
assert.strictEqual(R.kanKoebe('xyz', null, nu), 'Ukendt produkt.');
assert(R.kanKoebe('maaned', a, nu), 'ikke to abonnementer');
assert(R.kanKoebe('aar', a, nu), 'ikke årskort oven i abonnement');
assert.strictEqual(R.kanKoebe('aar', { aarskort_til: new Date(nu + dag).toISOString() }, nu), null, 'årskort kan forlænges');
assert.strictEqual(R.kanKoebe('maaned', { ...a, abonnement_status: 'canceled', abonnement_til: null }, nu), null);

// Returadresse
assert.strictEqual(R.returAdresse('https://monatool.dk/', '/konto.html'), 'https://monatool.dk/konto.html');
assert.strictEqual(R.returAdresse('https://x.github.io/Mona-Tool', '/konto.html'), 'https://x.github.io/Mona-Tool/konto.html');
assert.throws(() => R.returAdresse('', '/x')); assert.throws(() => R.returAdresse('javascript:alert(1)', '/x'));

// Webhook-beslutninger
const ev = (type, object) => ({ type, data: { object } });
assert.deepStrictEqual(R.webhookHandling(ev('checkout.session.completed', { mode: 'subscription', subscription: 'sub_1', customer: 'cus_1', metadata: { bruger_id: 'u1' } })),
  { type: 'abonnement', bruger: 'u1', kunde: 'cus_1', abonnement: 'sub_1' });
assert.deepStrictEqual(R.webhookHandling(ev('checkout.session.completed', { id: 'cs_1', mode: 'payment', payment_status: 'paid', amount_total: 39900, currency: 'dkk', customer: 'cus_1', client_reference_id: 'u1', metadata: { produkt: 'aar' } })),
  { type: 'aarskort', bruger: 'u1', kunde: 'cus_1', session: 'cs_1', beloeb: 39900, valuta: 'dkk' });
assert.strictEqual(R.webhookHandling(ev('checkout.session.completed', { mode: 'payment', payment_status: 'unpaid', metadata: { produkt: 'aar', bruger_id: 'u1' } })).type, 'ignorer');
assert.strictEqual(R.webhookHandling(ev('checkout.session.completed', { mode: 'payment', payment_status: 'paid', metadata: {} })).type, 'ignorer');
assert.strictEqual(R.webhookHandling(ev('customer.subscription.deleted', { ...sub, metadata: { bruger_id: 'u1' } })).bruger, 'u1');
assert.strictEqual(R.webhookHandling(ev('invoice.paid', {})).type, 'ignorer');

// Konto fra serveren
const lokal = K.nyKonto({ navn: 'Mona', praeferencer: ['krimi', 'kvinde-kvinde'], gratisSerie: 'skagenlys', voksen: true, maksHede: 4 }, nu);
const profil = { navn: 'Mona', gratis_serie: 'skagenlys', voksen: true, stemme: 'enhed', praeferencer: null, maks_hede: null, praeferencer_samtykke: null };
let k = K.fraServer(lokal, profil, { abonnement_til: null, aarskort_til: null }, 'mona@eksempel.dk');
assert.strictEqual(k.plan, 'gratis'); assert.strictEqual(k.server, true); assert.strictEqual(k.email, 'mona@eksempel.dk');
assert.deepStrictEqual(k.praeferencer, ['krimi', 'kvinde-kvinde'], 'uden samtykke beholdes de lokale emner');
const om30 = new Date(Date.now() + 30 * dag).toISOString(), om300 = new Date(Date.now() + 300 * dag).toISOString();
k = K.fraServer(lokal, profil, { abonnement_til: om30, opsagt: true, stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1' }, 'm@x.dk');
assert(K.erPremium(k)); assert.strictEqual(k.kilde, 'abonnement'); assert.strictEqual(k.opsagt, true); assert(k.loebendeAbonnement);
k = K.fraServer(lokal, profil, { abonnement_til: om30, aarskort_til: om300, opsagt: true }, 'm@x.dk');
assert.strictEqual(k.kilde, 'aarskort'); assert.strictEqual(k.premiumTil, Date.parse(om300)); assert.strictEqual(k.opsagt, false);
k = K.fraServer(lokal, { ...profil, praeferencer_samtykke: '2026-12-07T00:00:00Z', praeferencer: ['1800tal'], maks_hede: 3 }, null, 'm@x.dk');
assert.deepStrictEqual(k.praeferencer, ['1800tal']); assert.strictEqual(k.maksHede, 3); assert(k.gemPraeferencer);
k = K.fraServer(lokal, { ...profil, voksen: false }, null, 'm@x.dk');
assert.strictEqual(k.maksHede, 2, 'uden 18+ højst hede 2');

// Operator
assert(R.erPremium({ operator: true }, nu)); assert(R.kanKoebe('maaned', { operator: true }, nu), 'operator skal ikke betale');
k = K.fraServer(lokal, profil, { operator: true }, 'm@x.dk');
assert(K.erPremium(k)); assert.strictEqual(k.kilde, 'operator'); assert(K.harSerie(k, 'dronningens-naetter')); assert(K.kanBrugeStemme(k, 'eleven-fortaeller'));
assert.strictEqual(K.bogeTilbage(k), Infinity);
k = K.fraServer({ ...lokal, operator: true }, profil, { operator: false }, 'm@x.dk');
assert(!K.erPremium(k), 'serveren bestemmer operator, ikke den lokale kopi');
assert.match(K.OPERATOR_HASH, /^[0-9a-f]{64}$/); for (const v of ['MONA-AAAA-BBBB-CCCC.', ' mona-aaaa-bbbb-cccc ', 'MONA AAAA BBBB CCCC', 'monaaaaabbbbcccc', '"MONA-AAAA-BBBB-CCCC",'])
  assert.strictEqual(K.normaliserKode(v), 'MONA-AAAA-BBBB-CCCC', v);

// Til serveren: følsomme valg kun med samtykke
let p = K.tilServerProfil(lokal, nu);
assert.strictEqual(p.praeferencer, null); assert.strictEqual(p.maks_hede, null); assert.strictEqual(p.praeferencer_samtykke, null);
assert.strictEqual(p.gratis_serie, 'skagenlys');
p = K.tilServerProfil({ ...lokal, gemPraeferencer: true, samtykkeTid: nu }, nu);
assert.deepStrictEqual(p.praeferencer, ['krimi', 'kvinde-kvinde']); assert.strictEqual(p.maks_hede, 4);
assert.strictEqual(p.praeferencer_samtykke, new Date(nu).toISOString());
assert(!('plan' in p) && !('premiumTil' in p), 'appen sender aldrig adgang til serveren');

console.log('server: alle test ok');
