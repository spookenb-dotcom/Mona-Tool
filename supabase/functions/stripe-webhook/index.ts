// POST /functions/v1/stripe-webhook  (kaldes af Stripe, ikke af appen)
// Tjekker Stripes signatur og opdaterer tabellen `adgang`. Det er KUN her Premium tændes og slukkes.
// Deployes med --no-verify-jwt (se supabase/config.toml), fordi Stripe ikke har et Supabase-login.
import { admin, kryptering, miljoe, stripe } from '../_shared/server.ts';
import { adgangFraAbonnement, webhookHandling } from '../_shared/regler.js';

const HEMMELIGHED = miljoe('STRIPE_WEBHOOK_SECRET');

async function gemAbonnement(sub: any, brugerId?: string) {
  const felter = adgangFraAbonnement(sub);
  // Find brugeren: metadata på abonnementet, ellers via Stripe-kunden.
  let q = admin.from('adgang').update(felter);
  q = brugerId ? q.eq('id', brugerId) : q.eq('stripe_customer_id', felter.stripe_customer_id);
  // En sen besked om et gammelt, stoppet abonnement må ikke overskrive et nyere, aktivt.
  if (!felter.abonnement_til) q = q.or(`stripe_subscription_id.is.null,stripe_subscription_id.eq.${sub.id}`);
  const { data, error } = await q.select('id');
  if (error) throw error;
  if (!data?.length) console.warn('Abonnement ikke gemt (ukendt bruger eller gammelt abonnement)', sub.id);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Kun POST', { status: 405 });
  const signatur = req.headers.get('Stripe-Signature');
  const krop = await req.text();
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(krop, signatur!, HEMMELIGHED, undefined, kryptering);
  } catch (e) {
    console.warn('Ugyldig signatur', (e as Error).message);
    return new Response('Ugyldig signatur', { status: 400 });
  }

  try {
    const h = webhookHandling(event);
    if (h.type === 'abonnement') {
      if (h.kunde) await admin.from('adgang').update({ stripe_customer_id: h.kunde }).eq('id', h.bruger);
      const sub = await stripe.subscriptions.retrieve(h.abonnement);
      await gemAbonnement(sub, h.bruger);
    } else if (h.type === 'abonnement-opdateret') {
      await gemAbonnement(h.abonnement, h.bruger);
    } else if (h.type === 'aarskort') {
      if (h.kunde) await admin.from('adgang').update({ stripe_customer_id: h.kunde }).eq('id', h.bruger);
      const { error } = await admin.rpc('registrer_aarskort', {
        p_session: h.session, p_bruger: h.bruger, p_beloeb: h.beloeb, p_valuta: h.valuta,
      });
      if (error) throw error;
    }
    return new Response(JSON.stringify({ modtaget: true, handling: h.type }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    // 500 får Stripe til at prøve igen senere. Alle handlinger kan gentages uden at tælle dobbelt.
    console.error(event.type, e);
    return new Response('Fejl', { status: 500 });
  }
});
