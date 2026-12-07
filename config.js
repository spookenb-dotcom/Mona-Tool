// Mona Tool – forbindelse til serveren (Supabase).
// Står felterne tomme, kører appen som prototype: kontoen ligger kun på enheden, og betalingen er en test.
// Udfyld dem, når Supabase er sat op (se OPSAETNING.md, trin 1). Begge værdier er offentlige og må gerne ligge her.
// Den hemmelige "service_role"-nøgle og Stripe-nøgler må ALDRIG stå i denne fil.
window.MONA_CONFIG = {
  supabaseUrl: '',      // fx 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: '',  // "anon public" / "publishable" nøglen
};
