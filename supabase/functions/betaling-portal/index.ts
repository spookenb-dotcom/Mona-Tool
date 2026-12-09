// POST /functions/v1/betaling-portal
// Sender brugeren til Polars kundeportal: opsig eller genoptag abonnement, skift kort, hent kvitteringer.
import { bruger, hentAdgang, miljoe, polar, serve, svar } from '../_shared/server.ts';
import { returAdresse } from '../_shared/regler.js';

serve(async (req) => {
  const u = await bruger(req);
  if (!u) return svar({ fejl: 'Du skal være logget ind.' }, 401);
  const a = await hentAdgang(u.id);
  if (!a?.kunde_id) return svar({ fejl: 'Du har ikke købt noget endnu.' }, 404);

  const s = await polar.customerSessions.create({
    customer_id: a.kunde_id,
    return_url: returAdresse(miljoe('APP_URL'), '/konto.html#premium'),
  });
  return svar({ url: s.customer_portal_url });
});
