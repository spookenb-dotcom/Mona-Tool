// POST /functions/v1/betaling-checkout  { produkt: 'maaned' | 'aar', samtykke: true, kode?: 'TESTKODE' }
// Opretter en Polar Checkout-side og svarer { url }. Premium aktiveres først, når webhooken får besked fra Polar.
import { bruger, hentAdgang, miljoe, polar, serve, svar } from '../_shared/server.ts';
import { findRabat, kanKoebe, PRODUKTER, rensKode, returAdresse } from '../_shared/regler.js';

serve(async (req) => {
  const u = await bruger(req);
  if (!u) return svar({ fejl: 'Du skal være logget ind.' }, 401);

  const { produkt, samtykke, kode } = await req.json().catch(() => ({}));
  const p = PRODUKTER[produkt as keyof typeof PRODUKTER];
  if (!p) return svar({ fejl: 'Ukendt produkt.' }, 400);
  // Digitale ydelser: brugeren skal acceptere, at levering starter med det samme, og at fortrydelsesretten
  // dermed bortfalder (forbrugeraftalelovens § 18, stk. 2, nr. 13). Det bekræftes i appen før køb.
  if (samtykke !== true) return svar({ fejl: 'Du skal acceptere handelsbetingelserne.' }, 400);

  const nej = kanKoebe(p.id, await hentAdgang(u.id));
  if (nej) return svar({ fejl: nej }, 409);

  // Testkode (fx til testere): slås op i Polar, så rabatten er sat på forhånd i betalingssiden.
  let discount_id: string | undefined;
  if (kode) {
    if (!rensKode(kode)) return svar({ fejl: 'Koden er ikke gyldig.' }, 400);
    const liste = await polar.discounts.list({ query: rensKode(kode), limit: 20 });
    const rabat = findRabat(liste.items, kode);
    if (!rabat) return svar({ fejl: 'Koden findes ikke eller er udløbet.' }, 404);
    discount_id = rabat.id;
  }

  const appUrl = miljoe('APP_URL');
  const checkout = await polar.checkouts.create({
    products: [miljoe(p.produktEnv)],
    // Kobler Polar-kunden til Mona-kontoen. Webhooken finder brugeren via customer.external_id.
    external_customer_id: u.id,
    customer_email: u.email ?? null,
    // Metadata kopieres af Polar til ordren og abonnementet.
    metadata: { bruger_id: u.id, produkt: p.id, samtykke: new Date().toISOString() },
    ...(discount_id ? { discount_id } : {}),
    allow_discount_codes: true,
    locale: 'da',
    success_url: returAdresse(appUrl, '/konto.html?betaling=ok#premium'),
    return_url: returAdresse(appUrl, '/konto.html?betaling=annulleret#premium'),
  });

  return svar({ url: checkout.url });
});
