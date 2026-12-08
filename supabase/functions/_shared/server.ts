// Fælles hjælpere til Monas Edge Functions (Supabase, Deno).
import Stripe from 'npm:stripe@23';
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

export function miljoe(navn: string): string {
  const v = Deno.env.get(navn);
  if (!v) throw new Error(`Miljøvariablen ${navn} mangler. Se OPSAETNING.md.`);
  return v;
}

// Stripe-nøglen kan mangle, indtil betaling er sat op; så fejler kun betalingsfunktionerne.
export const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || 'sk_mangler', {
  httpClient: Stripe.createFetchHttpClient(),
});
export const kryptering = Stripe.createSubtleCryptoProvider();

/** Klient med service-nøglen. Den omgår RLS, så den bruges kun på serveren. */
// Nye projekter har nøglen i SUPABASE_SECRET_KEYS (JSON); den gamle SUPABASE_SERVICE_ROLE_KEY bruges, hvis den findes.
function serviceNoegle(): string {
  const gammel = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (gammel) return gammel;
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); if (k.default) return k.default; } catch (_) { /* ingen */ }
  throw new Error('Serverens hemmelige nøgle mangler (SUPABASE_SECRET_KEYS).');
}
export const admin: SupabaseClient = createClient(miljoe('SUPABASE_URL'), serviceNoegle(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Appen kalder med brugerens login-token (ikke cookies), så CORS kan være åben.
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function svar(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

/** Find den indloggede bruger ud fra Authorization-headeren. */
export async function bruger(req: Request): Promise<User | null> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error ? null : data.user;
}

/** Hent brugerens adgangsrække (oprettes af databasen ved tilmelding). */
export async function hentAdgang(id: string) {
  const { data, error } = await admin.from('adgang').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

/** Find eller opret Stripe-kunden til brugeren. */
export async function stripeKunde(u: User): Promise<string> {
  const a = await hentAdgang(u.id);
  if (a?.stripe_customer_id) return a.stripe_customer_id;
  const k = await stripe.customers.create({
    email: u.email,
    metadata: { bruger_id: u.id },
    preferred_locales: ['da'],
  });
  const { error } = await admin.from('adgang').update({ stripe_customer_id: k.id }).eq('id', u.id);
  if (error) throw error;
  return k.id;
}

/** Standardsvar for en funktion: CORS, kun POST, fejl som dansk JSON. */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return svar({ fejl: 'Kun POST' }, 405);
    try {
      return await handler(req);
    } catch (e) {
      console.error(e);
      return svar({ fejl: 'Der skete en fejl på serveren. Prøv igen om lidt.' }, 500);
    }
  });
}
