// Mona – ren forretningslogik til serverfunktionerne (ingen netværk, kan testes med Node).
// Bruges af Edge Functions (Deno) og af test/server.test.mjs. Betaling: Polar (merchant of record).

/** Produkterne. Priserne står i Polar; her er kun hvad de giver, og hvilken miljøvariabel der har produktets id. */
export const PRODUKTER = {
  maaned: { id: 'maaned', type: 'abonnement', produktEnv: 'POLAR_PRODUKT_MAANED' },
  aar: { id: 'aar', type: 'engangskoeb', produktEnv: 'POLAR_PRODUKT_AAR', dage: 365 },
};

/** Abonnementsstatus hos Polar, der giver adgang (past_due: Polar prøver stadig at trække beløbet). */
const AKTIVE = new Set(['active', 'trialing', 'past_due']);

/** Polar sender datoer som ISO-tekst. Returnerer ISO-tekst eller null. */
function iso(d) {
  if (!d) return null;
  const t = Date.parse(d);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/**
 * Felter i tabellen `adgang` ud fra et Polar-abonnement.
 * "Opsagt" hos Polar betyder at det stopper ved periodens slut (cancel_at_period_end); status er stadig active,
 * indtil Polar sender subscription.revoked (status canceled). Så slukkes adgangen.
 */
export function adgangFraAbonnement(sub) {
  const aktiv = AKTIVE.has(sub.status);
  // Slutdato: er abonnementet opsagt, står slutdatoen i ends_at; ellers slutter den betalte periode current_period_end.
  const slut = aktiv ? (iso(sub.ends_at) || iso(sub.current_period_end)) : null;
  return {
    abonnement_id: sub.id,
    kunde_id: sub.customer_id || (sub.customer && sub.customer.id) || null,
    abonnement_status: sub.status,
    abonnement_til: slut,
    opsagt: aktiv && !!sub.cancel_at_period_end,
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
  return !!(adgang && adgang.abonnement_id && AKTIVE.has(adgang.abonnement_status)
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

/** Monas bruger-id på en Polar-ordre eller et Polar-abonnement: kundens external_id (sat ved checkout), ellers metadata. */
export function brugerFra(o) {
  return (o && o.customer && o.customer.external_id) || (o && o.metadata && o.metadata.bruger_id) || null;
}

/**
 * Hvad skal webhooken gøre med en (allerede signaturtjekket) Polar-hændelse? Ren beslutning, så den kan testes.
 * @param {{type:string,data:any}} event
 * @param {{maaned?:string, aar?:string}} produktIder Polar-produkternes id'er fra miljøvariablerne.
 */
export function webhookHandling(event, produktIder = {}) {
  const o = event && event.data;
  if (!o) return { type: 'ignorer', grund: 'tom hændelse' };
  switch (event.type) {
    case 'order.paid': {
      // Kun årskortet håndteres her. Abonnementets betalinger kommer som subscription.*-hændelser.
      if (!produktIder.aar || o.product_id !== produktIder.aar) return { type: 'ignorer', grund: 'ikke årskort' };
      if (o.billing_reason !== 'purchase') return { type: 'ignorer', grund: 'ikke et nyt køb' };
      if (o.paid !== true && o.status !== 'paid') return { type: 'ignorer', grund: 'ikke betalt endnu' };
      const bruger = brugerFra(o);
      if (!bruger) return { type: 'ignorer', grund: 'mangler bruger' };
      return { type: 'aarskort', bruger, kunde: o.customer_id || null, ordre: o.id, beloeb: o.total_amount, valuta: o.currency };
    }
    case 'subscription.created':
    case 'subscription.updated':
    case 'subscription.active':
    case 'subscription.canceled':
    case 'subscription.uncanceled':
    case 'subscription.revoked':
    case 'subscription.past_due': {
      if (!produktIder.maaned || o.product_id !== produktIder.maaned) return { type: 'ignorer', grund: 'ikke Mona Plus-abonnement' };
      return { type: 'abonnement', abonnement: o, bruger: brugerFra(o) };
    }
    default:
      return { type: 'ignorer', grund: 'hændelse bruges ikke' };
  }
}

// Testkode/rabatkode: kun bogstaver, tal og bindestreg. Finder rabatten med præcis den kode (uanset store/små bogstaver).
export function rensKode(kode) {
  const k = String(kode ?? '').trim();
  return /^[A-Za-z0-9-]{3,32}$/.test(k) ? k : null;
}
export function findRabat(items, kode) {
  const k = rensKode(kode);
  if (!k) return null;
  return (items || []).find(d => d && typeof d.code === 'string' && d.code.toUpperCase() === k.toUpperCase()) || null;
}
