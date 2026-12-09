// POST /functions/v1/stemme  { tekst, stemme }  ->  audio/mpeg
// Premium-oplæsning med Microsofts officielle Azure Speech API (licenseret til kommerciel brug,
// i modsætning til de gratis Edge-stemmer). Kun for Mona Plus, med et månedligt loft over tegn.
// Kræver hemmelighederne AZURE_SPEECH_KEY og AZURE_SPEECH_REGION (fx westeurope). Se OPSAETNING.md.
import { admin, bruger, CORS, hentAdgang, serve, svar } from '../_shared/server.ts';
import { erPremium } from '../_shared/regler.js';
import { AZURE_STEMMER, ssml, MAKS_TEGN_PR_KALD, TEGN_PR_MAANED } from '../_shared/stemmer.js';

serve(async (req) => {
  const u = await bruger(req);
  if (!u) return svar({ fejl: 'Du skal være logget ind.' }, 401);
  if (!erPremium(await hentAdgang(u.id))) return svar({ fejl: 'Premium-stemmer kræver Mona Plus.' }, 403);

  const { tekst, stemme } = await req.json().catch(() => ({}));
  const s = (AZURE_STEMMER as Record<string, { navn: string; sprog: string }>)[stemme];
  if (!s) return svar({ fejl: 'Ukendt stemme.' }, 400);
  const ren = String(tekst || '').trim();
  if (!ren) return svar({ fejl: 'Der er ingen tekst at læse op.' }, 400);
  if (ren.length > MAKS_TEGN_PR_KALD) return svar({ fejl: 'Teksten er for lang til ét kald.' }, 400);

  const key = Deno.env.get('AZURE_SPEECH_KEY'), region = Deno.env.get('AZURE_SPEECH_REGION');
  if (!key || !region) return svar({ fejl: 'Premium-stemmerne er ikke sat op endnu.' }, 503);

  // Reservér tegnene før kaldet, så loftet holder, også ved mange samtidige kald.
  const { data: brugt, error } = await admin.rpc('reserver_stemme_tegn', { p_bruger: u.id, p_tegn: ren.length, p_graense: TEGN_PR_MAANED });
  if (error) throw error;
  if (brugt < 0) return svar({ fejl: 'Du har brugt månedens premium-oplæsning. Den nulstilles den 1. i næste måned.' }, 429);

  const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'mona',
    },
    body: ssml(ren, s),
  });
  if (!r.ok) {
    console.error('Azure', r.status, await r.text().catch(() => ''));
    await admin.rpc('reserver_stemme_tegn', { p_bruger: u.id, p_tegn: -ren.length, p_graense: TEGN_PR_MAANED });
    return svar({ fejl: 'Stemmen svarede ikke. Prøv igen om lidt.' }, 502);
  }
  return new Response(r.body, {
    headers: { ...CORS, 'Content-Type': 'audio/mpeg', 'X-Mona-Tegn-Brugt': String(brugt), 'X-Mona-Tegn-Graense': String(TEGN_PR_MAANED),
      'Access-Control-Expose-Headers': 'X-Mona-Tegn-Brugt, X-Mona-Tegn-Graense' },
  });
});
