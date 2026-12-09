// POST /functions/v1/polar-webhook  (kaldes af Polar, ikke af appen)
// Tjekker Polars signatur (Standard Webhooks) og opdaterer tabellen `adgang`. Det er KUN her Premium tændes og slukkes.
// Deployes med verify_jwt = false (se supabase/config.toml), fordi Polar ikke har et Supabase-login.
import { admin, produktIder, webhooks } from '../_shared/server.ts';
import { adgangFraAbonnement, webhookHandling } from '../_shared/regler.js';

// Tål kopi-indsæt-rester i hemmeligheden: mellemrum, linjeskift og anførselstegn.
const HEMMELIGHED = (Deno.env.get('POLAR_WEBHOOK_SECRET') || '').trim().replace(/^["']|["']$/g, '');

async function gemAbonnement(sub: any, brugerId: string | null) {
  const felter = adgangFraAbonnement(sub);
  // Find brugeren: kundens external_id (= Mona-bruger-id), ellers via Polar-kunden.
  let q = admin.from('adgang').update(felter);
  q = brugerId ? q.eq('id', brugerId) : q.eq('kunde_id', felter.kunde_id);
  // En sen besked om et gammelt, stoppet abonnement må ikke overskrive et nyere, aktivt.
  if (!felter.abonnement_til) q = q.or(`abonnement_id.is.null,abonnement_id.eq.${sub.id}`);
  const { data, error } = await q.select('id');
  if (error) throw error;
  if (!data?.length) console.warn('Abonnement ikke gemt (ukendt bruger eller gammelt abonnement)', sub.id);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Kun POST', { status: 405 });
  if (!HEMMELIGHED) return new Response('Webhook ikke sat op', { status: 503 });
  const krop = await req.text();
  let event: any;
  try {
    event = await webhooks.validateEvent(krop, {
      'webhook-id': req.headers.get('webhook-id') ?? '',
      'webhook-timestamp': req.headers.get('webhook-timestamp') ?? '',
      'webhook-signature': req.headers.get('webhook-signature') ?? '',
    }, HEMMELIGHED);
  } catch (e) {
    // Hændelsestyper, som denne SDK-version ikke kender, kvitteres og ignoreres; alt andet afvises.
    if (e instanceof webhooks.PolarWebhookUnknownTypeError) return new Response('Ignoreret', { status: 202 });
    console.warn('Ugyldig webhook', (e as Error).name, (e as Error).message);
    return new Response('Ugyldig signatur', { status: 403 });
  }

  try {
    const h = webhookHandling(event, produktIder());
    if (h.type === 'abonnement') {
      await gemAbonnement(h.abonnement, h.bruger);
    } else if (h.type === 'aarskort') {
      if (h.kunde) await admin.from('adgang').update({ kunde_id: h.kunde }).eq('id', h.bruger).is('kunde_id', null);
      const { error } = await admin.rpc('registrer_aarskort', {
        p_session: h.ordre, p_bruger: h.bruger, p_beloeb: h.beloeb, p_valuta: h.valuta,
      });
      if (error) throw error;
    }
    return new Response(JSON.stringify({ modtaget: true, handling: h.type }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    // 500 får Polar til at prøve igen senere. Alle handlinger kan gentages uden at tælle dobbelt.
    console.error(event.type, e);
    return new Response('Fejl', { status: 500 });
  }
});
