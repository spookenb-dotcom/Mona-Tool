// Mona – premium-stemmer (Azure Speech). Ren logik, bruges af Edge Function "stemme" og testes med Node.
// Id'erne svarer til STEMMER i konto.js.

/** Mona-id -> Azure-stemme. Alle er officielle Azure Neural-stemmer. */
export const AZURE_STEMMER = {
  'azure-christel': { navn: 'da-DK-ChristelNeural', sprog: 'da-DK' },
  'azure-jeppe': { navn: 'da-DK-JeppeNeural', sprog: 'da-DK' },
  'azure-ava': { navn: 'en-US-AvaMultilingualNeural', sprog: 'en-US' },
  'azure-andrew': { navn: 'en-US-AndrewMultilingualNeural', sprog: 'en-US' },
};

/** Månedligt loft pr. Mona Plus-bruger (forretningsplanen: 150.000 tegn ≈ 2–3 timers oplæsning). */
export const TEGN_PR_MAANED = 150000;
/** Én tekstbid pr. kald (Azure tillader 10 min lyd pr. kald; 3000 tegn er ca. 3–4 min). */
export const MAKS_TEGN_PR_KALD = 3000;

export function escXml(s) {
  return String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]))
    // Kontroltegn er ikke tilladt i XML.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ');
}

export function ssml(tekst, stemme) {
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${stemme.sprog}">`
    + `<voice name="${stemme.navn}">${escXml(tekst)}</voice></speak>`;
}
