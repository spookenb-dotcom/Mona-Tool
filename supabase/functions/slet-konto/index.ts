// POST /functions/v1/slet-konto
// Sletter brugerens konto (GDPR art. 17): stopper et løbende abonnement og sletter login, profil og adgang.
// Ordrer og kvitteringer bliver hos Polar (merchant of record), fordi bogføringsloven kræver, at de gemmes i 5 år.
import { admin, bruger, hentAdgang, polar, serve, svar } from '../_shared/server.ts';

serve(async (req) => {
  const u = await bruger(req);
  if (!u) return svar({ fejl: 'Du skal være logget ind.' }, 401);
  const a = await hentAdgang(u.id);
  if (a?.abonnement_id && !['canceled', 'incomplete_expired'].includes(a.abonnement_status)) {
    // Stop abonnementet med det samme, så der ikke trækkes flere penge for en slettet konto.
    await polar.subscriptions.revoke(a.abonnement_id).catch((e: any) => {
      // Allerede stoppet eller findes ikke: fint, kontoen slettes alligevel.
      const status = e?.statusCode ?? e?.status;
      if (status !== 403 && status !== 404) throw e;
    });
  }
  const { error } = await admin.auth.admin.deleteUser(u.id); // profiler, adgang og betalinger slettes med (on delete cascade)
  if (error) throw error;
  return svar({ slettet: true });
});
