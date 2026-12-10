// Kør: node test/server.test.mjs  (forretningslogik for login og betaling, uden netværk)
import assert from 'node:assert';
import { createRequire } from 'node:module';
import * as R from '../supabase/functions/_shared/regler.js';
const K = createRequire(import.meta.url)('../konto.js');

const nu = Date.UTC(2026, 11, 7, 12), s = ms => Math.floor(ms / 1000), dag = 864e5;

// Polar-abonnement -> adgang
const iso = ms => new Date(ms).toISOString();
const sub = { id: 'sub_1', customer_id: 'cus_1', product_id: 'prod_m', status: 'active', cancel_at_period_end: false,
  current_period_end: iso(nu + 30 * dag), ends_at: null, customer: { id: 'cus_1', external_id: 'u1' }, metadata: { bruger_id: 'u1' } };
let a = R.adgangFraAbonnement(sub);
assert.strictEqual(a.abonnement_til, iso(nu + 30 * dag));
assert.strictEqual(a.opsagt, false); assert.strictEqual(a.kunde_id, 'cus_1'); assert.strictEqual(a.abonnement_id, 'sub_1');
const opsagtSub = R.adgangFraAbonnement({ ...sub, cancel_at_period_end: true, ends_at: iso(nu + 20 * dag) });
assert.strictEqual(opsagtSub.opsagt, true, 'opsagt i portalen'); assert.strictEqual(opsagtSub.abonnement_til, iso(nu + 20 * dag), 'ends_at gælder');
assert.strictEqual(R.adgangFraAbonnement({ ...sub, status: 'past_due' }).abonnement_til !== null, true, 'past_due beholder adgang');
for (const st of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused']) {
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

// Webhook-beslutninger (Polar)
const ider = { maaned: 'prod_m', aar: 'prod_a' };
const ev = (type, data) => ({ type, timestamp: iso(nu), data });
const ordre = { id: 'ord_1', product_id: 'prod_a', billing_reason: 'purchase', paid: true, status: 'paid', total_amount: 39900, currency: 'dkk',
  customer_id: 'cus_1', customer: { id: 'cus_1', external_id: 'u1' }, metadata: { bruger_id: 'u1', produkt: 'aar' } };
assert.deepStrictEqual(R.webhookHandling(ev('order.paid', ordre), ider),
  { type: 'aarskort', bruger: 'u1', kunde: 'cus_1', ordre: 'ord_1', beloeb: 39900, valuta: 'dkk' });
assert.strictEqual(R.webhookHandling(ev('order.paid', { ...ordre, customer: { id: 'cus_1', external_id: null } }), ider).bruger, 'u1', 'metadata som reserve');
assert.strictEqual(R.webhookHandling(ev('order.paid', { ...ordre, paid: false, status: 'pending' }), ider).type, 'ignorer', 'ikke betalt');
assert.strictEqual(R.webhookHandling(ev('order.paid', { ...ordre, product_id: 'prod_andet' }), ider).type, 'ignorer', 'andet produkt');
assert.strictEqual(R.webhookHandling(ev('order.paid', { ...ordre, product_id: 'prod_m', billing_reason: 'subscription_cycle' }), ider).type, 'ignorer', 'abonnement via subscription.*');
assert.strictEqual(R.webhookHandling(ev('order.paid', { ...ordre, customer: {}, metadata: {} }), ider).type, 'ignorer', 'mangler bruger');
assert.strictEqual(R.webhookHandling(ev('order.paid', ordre), {}).type, 'ignorer', 'uden produkt-id i miljøet tændes intet');
for (const t of ['subscription.created', 'subscription.active', 'subscription.updated', 'subscription.canceled', 'subscription.uncanceled', 'subscription.revoked', 'subscription.past_due']) {
  const h = R.webhookHandling(ev(t, sub), ider);
  assert.strictEqual(h.type, 'abonnement', t); assert.strictEqual(h.bruger, 'u1'); assert.strictEqual(h.abonnement, sub);
}
assert.strictEqual(R.webhookHandling(ev('subscription.active', { ...sub, product_id: 'prod_andet' }), ider).type, 'ignorer');
assert.strictEqual(R.webhookHandling(ev('checkout.updated', {}), ider).type, 'ignorer');
assert.strictEqual(R.webhookHandling({ type: 'order.paid' }, ider).type, 'ignorer');

// Konto fra serveren
const lokal = K.nyKonto({ navn: 'Mona', praeferencer: ['krimi', 'kvinde-kvinde'], gratisSerie: 'skagenlys', voksen: true, maksHede: 4 }, nu);
const profil = { navn: 'Mona', gratis_serie: 'skagenlys', voksen: true, stemme: 'enhed', praeferencer: null, maks_hede: null, praeferencer_samtykke: null };
let k = K.fraServer(lokal, profil, { abonnement_til: null, aarskort_til: null }, 'mona@eksempel.dk');
assert.strictEqual(k.plan, 'gratis'); assert.strictEqual(k.server, true); assert.strictEqual(k.email, 'mona@eksempel.dk');
assert.deepStrictEqual(k.praeferencer, ['krimi', 'kvinde-kvinde'], 'uden samtykke beholdes de lokale emner');
const om30 = new Date(Date.now() + 30 * dag).toISOString(), om300 = new Date(Date.now() + 300 * dag).toISOString();
k = K.fraServer(lokal, profil, { abonnement_til: om30, opsagt: true, abonnement_id: 'sub_1', kunde_id: 'cus_1' }, 'm@x.dk');
assert(K.erPremium(k)); assert.strictEqual(k.kilde, 'abonnement'); assert.strictEqual(k.opsagt, true); assert(k.loebendeAbonnement); assert(k.harBetaling);
k = K.fraServer(lokal, profil, { abonnement_til: om30, stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1' }, 'm@x.dk');
assert(k.loebendeAbonnement && k.harBetaling, 'gamle kolonnenavne virker indtil databasen er opdateret');
k = K.fraServer(lokal, profil, { abonnement_til: om30, aarskort_til: om300, opsagt: true }, 'm@x.dk');
assert.strictEqual(k.kilde, 'aarskort'); assert.strictEqual(k.premiumTil, Date.parse(om300)); assert.strictEqual(k.opsagt, false);
k = K.fraServer(lokal, { ...profil, praeferencer_samtykke: '2026-12-07T00:00:00Z', praeferencer: ['1800tal'], maks_hede: 3 }, null, 'm@x.dk');
assert.deepStrictEqual(k.praeferencer, ['1800tal']); assert.strictEqual(k.maksHede, 3); assert(k.gemPraeferencer);
k = K.fraServer(lokal, { ...profil, voksen: false }, null, 'm@x.dk');
assert.strictEqual(k.maksHede, 2, 'uden 18+ højst hede 2');

// Operator
assert(R.erPremium({ operator: true }, nu)); assert(R.kanKoebe('maaned', { operator: true }, nu), 'operator skal ikke betale');
k = K.fraServer(lokal, profil, { operator: true }, 'm@x.dk');
assert(K.erPremium(k)); assert.strictEqual(k.kilde, 'operator'); assert(K.harSerie(k, 'dronningens-naetter')); assert(K.kanBrugeStemme(k, 'eleven-daniel'));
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

// Testkode: præcis match på koden, skrald afvises
{
  const items = [{ id: 'a', code: 'MONATEST2' }, { id: 'b', code: 'MONATEST' }, { id: 'c', code: null }];
  assert.strictEqual(R.findRabat(items, 'monatest').id, 'b');
  assert.strictEqual(R.findRabat(items, ' MONATEST ').id, 'b');
  assert.strictEqual(R.findRabat(items, 'MONA'), null);
  assert.strictEqual(R.findRabat(items, "x'; drop"), null);
  assert.strictEqual(R.rensKode('ab'), null);
  assert.strictEqual(R.rensKode('A-1b2'), 'A-1b2');
  console.log('testkode: ok');
}

// Polar-API-version er låst (Polar kræver mindst 2026-10 fra 11. jan. 2027)
{
  const fs = await import('node:fs');
  const kilde = fs.readFileSync(new URL('../supabase/functions/_shared/server.ts', import.meta.url), 'utf8');
  const m = kilde.match(/npm:@polar-sh\/sdk@[\d.]+\/(\d{4}-\d{2})'/);
  assert(m, 'Polar-SDK skal importeres fra en versioneret sti');
  assert(m[1] >= '2026-10', 'Polar-API-version skal være 2026-10 eller nyere');
  const andre = fs.readdirSync(new URL('../supabase/functions/', import.meta.url)).flatMap((d) => {
    try { return [fs.readFileSync(new URL(`../supabase/functions/${d}/index.ts`, import.meta.url), 'utf8')]; } catch (_) { return []; }
  });
  assert(!andre.some((k) => /npm:@polar-sh\/sdk(@[\d.]+)?['\/]/.test(k)), 'kun _shared/server.ts importerer Polar-SDK');
  console.log('polar-version: ok');
}
