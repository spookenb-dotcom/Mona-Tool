// POST /functions/v1/betaling-portal
// Sender brugeren til Stripes kundeportal: opsig eller genoptag abonnement, skift kort, hent kvitteringer.
import { bruger, hentAdgang, miljoe, serve, stripe, svar } from '../_shared/server.ts';
import { returAdresse } from '../_shared/regler.js';

serve(async (req) => {
  const u = await bruger(req);
  if (!u) return svar({ fejl: 'Du skal være logget ind.' }, 401);
  const a = await hentAdgang(u.id);
  if (!a?.stripe_customer_id) return svar({ fejl: 'Du har ikke købt noget endnu.' }, 404);

  const s = await stripe.billingPortal.sessions.create({
    customer: a.stripe_customer_id,
    locale: 'da',
    return_url: returAdresse(miljoe('APP_URL'), '/konto.html#premium'),
  });
  return svar({ url: s.url });
});
