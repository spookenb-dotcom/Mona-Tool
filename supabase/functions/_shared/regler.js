// Mona Tool – ren forretningslogik til serverfunktionerne (ingen netværk, kan testes med Node).
// Bruges af Edge Functions (Deno) og af test/server.test.mjs.

/** Produkterne. Priserne står i Stripe; her er kun hvad de giver. */
export const PRODUKTER = {
  maaned: { id: 'maaned', mode: 'subscription', prisEnv: 'STRIPE_PRIS_MAANED' },
  aar: { id: 'aar', mode: 'payment', prisEnv: 'STRIPE_PRIS_AAR', dage: 365 },
};

/** Abonnementsstatus hos Stripe, der giver adgang (past_due: Stripe prøver stadig at trække beløbet). */
const AKTIVE = new Set(['active', 'trialing', 'past_due']);

/**
 * Hvornår slutter den betalte periode? Siden Stripe-API 2025-03 står den på abonnementets linjer,
 * før stod den på selve abonnementet. Vi læser begge.
 * @returns {number|null} sekunder siden 1970
 */
export function periodeSlut(sub) {
  const linjer = (sub && sub.items && sub.items.data) || [];
  const fraLinjer = linjer.map(l => l.current_period_end).filter(Number.isFinite);
  if (fraLinjer.length) return Math.max(...fraLinjer);
  return Number.isFinite(sub && sub.current_period_end) ? sub.current_period_end : null;
}

/** Felter i tabellen `adgang` ud fra et Stripe-abonnement. */
export function adgangFraAbonnement(sub) {
  const aktiv = AKTIVE.has(sub.status);
  const slut = aktiv ? periodeSlut(sub) : null;
  return {
    stripe_subscription_id: sub.id,
    stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer && sub.customer.id,
    abonnement_status: sub.status,
    abonnement_til: slut ? new Date(slut * 1000).toISOString() : null,
    opsagt: aktiv && !!(sub.cancel_at_period_end || sub.cancel_at),
    opdateret: new Date().toISOString(),
  };
}

/** Er der Premium lige nu ifølge en række fra `adgang`? */
export function erPremium(adgang, nu = Date.now()) {
  if (!adgang) return false;
  if (adgang.operator) return true;
  const til = [adgang.abonnement_til, adgang.aarskort_til].filter(Boolean).map(d => Date.parse(d));
  return til.some(t => t > nu);
}

/** Har brugeren et løbende abonnement, så der ikke skal sælges et til? */
export function harLoebendeAbonnement(adgang, nu = Date.now()) {
  return !!(adgang && adgang.stripe_subscription_id && AKTIVE.has(adgang.abonnement_status)
    && adgang.abonnement_til && Date.parse(adgang.abonnement_til) > nu);
}

/**
 * Må brugeren købe produktet? Returnerer null hvis ja, ellers en dansk forklaring.
 * Månedsabonnement: ikke hvis der allerede er et løbende abonnement.
 * Årskort: ikke hvis der er et løbende abonnement (så betaler man dobbelt); flere årskort i træk er ok.
 */
export function kanKoebe(produktId, adgang, nu = Date.now()) {
  if (!PRODUKTER[produktId]) return 'Ukendt produkt.';
  if (adgang && adgang.operator) return 'Operator-konti har allerede alt låst op og skal ikke betale.';
  if (harLoebendeAbonnement(adgang, nu)) return 'Du har allerede et abonnement. Du kan ændre det under "Administrer abonnement".';
  return null;
}

/** Udfyld returadresse ud fra APP_URL (stol aldrig på en adresse fra appen). */
export function returAdresse(appUrl, sti) {
  const base = String(appUrl || '').replace(/\/+$/, '');
  if (!/^https:\/\/[^/]+/.test(base) && !/^http:\/\/localhost(:\d+)?/.test(base)) throw new Error('APP_URL mangler eller er ugyldig');
  return base + sti;
}

/** Hvad skal webhooken gøre med en hændelse? Ren beslutning, så den kan testes. */
export function webhookHandling(event) {
  const o = event.data && event.data.object;
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const bruger = (o.metadata && o.metadata.bruger_id) || o.client_reference_id;
      if (!bruger) return { type: 'ignorer', grund: 'mangler bruger' };
      const kunde = typeof o.customer === 'string' ? o.customer : o.customer && o.customer.id;
      if (o.mode === 'subscription' && o.subscription) {
        return { type: 'abonnement', bruger, kunde, abonnement: typeof o.subscription === 'string' ? o.subscription : o.subscription.id };
      }
      if (o.mode === 'payment' && o.metadata && o.metadata.produkt === 'aar') {
        if (o.payment_status !== 'paid') return { type: 'ignorer', grund: 'ikke betalt endnu' };
        return { type: 'aarskort', bruger, kunde, session: o.id, beloeb: o.amount_total, valuta: o.currency };
      }
      return { type: 'ignorer', grund: 'ukendt køb' };
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return { type: 'abonnement-opdateret', abonnement: o, bruger: o.metadata && o.metadata.bruger_id };
    default:
      return { type: 'ignorer', grund: 'hændelse bruges ikke' };
  }
}
