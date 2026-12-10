// Fælles hjælpere til Monas Edge Functions (Supabase, Deno).
// Polar-API-version: den versionerede import sender headeren Polar-Version: 2027-01 på hvert kald.
// Polar kræver en fast version (mindst 2026-10) fra 11. jan. 2027. Webhook-endpointet i Polar skal stå på samme version.
// Skift kun version her og i Polar samtidig (se OPSAETNING.md, trin 5).
import { createPolar, webhooks } from 'npm:@polar-sh/sdk@1.0.2/2027-01';
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

export function miljoe(navn: string): string {
  const v = Deno.env.get(navn);
  if (!v) throw new Error(`Miljøvariablen ${navn} mangler. Se OPSAETNING.md.`);
  return v;
}

// Polar (merchant of record). POLAR_ENV=sandbox under test (sandbox.polar.sh), production når der tages rigtige penge.
// Nøglen kan mangle, indtil betaling er sat op; så fejler kun betalingsfunktionerne.
export const POLAR_ENV = Deno.env.get('POLAR_ENV') === 'production' ? 'production' : 'sandbox';
export const polar = createPolar({
  accessToken: Deno.env.get('POLAR_ACCESS_TOKEN') || 'polar_mangler',
  ...(POLAR_ENV === 'sandbox' ? { environment: 'sandbox' as const } : {}),
});
export { webhooks };

/** Polar-produkternes id'er (fra GitHub-hemmelighederne, se OPSAETNING.md). */
export function produktIder() {
  return { maaned: Deno.env.get('POLAR_PRODUKT_MAANED') || '', aar: Deno.env.get('POLAR_PRODUKT_AAR') || '' };
}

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
