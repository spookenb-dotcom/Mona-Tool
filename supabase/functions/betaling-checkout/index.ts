// POST /functions/v1/betaling-checkout  { produkt: 'maaned' | 'aar', samtykke: true }
// Opretter en Stripe Checkout-side og svarer { url }. Premium aktiveres først, når webhooken får besked fra Stripe.
import { bruger, hentAdgang, miljoe, serve, stripe, stripeKunde, svar } from '../_shared/server.ts';
import { kanKoebe, PRODUKTER, returAdresse } from '../_shared/regler.js';

serve(async (req) => {
  const u = await bruger(req);
  if (!u) return svar({ fejl: 'Du skal være logget ind.' }, 401);

  const { produkt, samtykke } = await req.json().catch(() => ({}));
  const p = PRODUKTER[produkt as keyof typeof PRODUKTER];
  if (!p) return svar({ fejl: 'Ukendt produkt.' }, 400);
  // Digitale ydelser: brugeren skal acceptere, at levering starter med det samme, og at fortrydelsesretten
  // dermed bortfalder (forbrugeraftalelovens § 18, stk. 2, nr. 13). Det bekræftes i appen før køb.
  if (samtykke !== true) return svar({ fejl: 'Du skal acceptere handelsbetingelserne.' }, 400);

  const nej = kanKoebe(p.id, await hentAdgang(u.id));
  if (nej) return svar({ fejl: nej }, 409);

  const kunde = await stripeKunde(u);
  const appUrl = miljoe('APP_URL');
  const metadata = { bruger_id: u.id, produkt: p.id, samtykke: new Date().toISOString() };

  const session = await stripe.checkout.sessions.create({
    mode: p.mode as 'subscription' | 'payment',
    customer: kunde,
    client_reference_id: u.id,
    line_items: [{ price: miljoe(p.prisEnv), quantity: 1 }],
    // Betalingsmetoder styres i Stripe Dashboard. MobilePay vises kun ved engangskøb (årskort),
    // fordi MobilePay ikke kan bruges til løbende træk.
    locale: 'da',
    allow_promotion_codes: true,
    billing_address_collection: 'auto',
    metadata,
    ...(p.mode === 'subscription'
      ? { subscription_data: { metadata } }
      : { payment_intent_data: { metadata }, invoice_creation: { enabled: true } }),
    success_url: returAdresse(appUrl, '/konto.html?betaling=ok#premium'),
    cancel_url: returAdresse(appUrl, '/konto.html?betaling=annulleret#premium'),
  });

  return svar({ url: session.url });
});
