// POST /functions/v1/slet-konto
// Sletter brugerens konto (GDPR art. 17): stopper et løbende abonnement og sletter login, profil og adgang.
// Kvitteringer bliver hos Stripe, fordi bogføringsloven kræver, at de gemmes i 5 år.
import { admin, bruger, hentAdgang, serve, stripe, svar } from '../_shared/server.ts';

serve(async (req) => {
  const u = await bruger(req);
  if (!u) return svar({ fejl: 'Du skal være logget ind.' }, 401);
  const a = await hentAdgang(u.id);
  if (a?.stripe_subscription_id && !['canceled', 'incomplete_expired'].includes(a.abonnement_status)) {
    await stripe.subscriptions.cancel(a.stripe_subscription_id).catch((e) => {
      if ((e as any)?.code !== 'resource_missing') throw e;
    });
  }
  if (a?.stripe_customer_id) {
    // Fjern koblingen til Mona-kontoen hos Stripe, men behold kunden af hensyn til bogføringen.
    await stripe.customers.update(a.stripe_customer_id, { metadata: { bruger_id: '', slettet: new Date().toISOString() } });
  }
  const { error } = await admin.auth.admin.deleteUser(u.id); // profiler, adgang og betalinger slettes med (on delete cascade)
  if (error) throw error;
  return svar({ slettet: true });
});
