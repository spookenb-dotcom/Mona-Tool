// Mona – login og betaling via serveren (Supabase + Polar).
// Er config.js ikke udfyldt, er MonaServer.aktiv false, og appen kører som prototype.
(function (root) {
  'use strict';
  const C = root.MONA_CONFIG || {};
  const aktiv = !!(C.supabaseUrl && C.supabaseAnonKey);
  const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
  let klientLoefte = null;

  function indlaesScript(src) {
    return new Promise((ok, fejl) => {
      const s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = ok; s.onerror = () => fejl(new Error(T('Kunne ikke hente login-modulet. Er der internet?')));
      document.head.appendChild(s);
    });
  }
  function klient() {
    if (!aktiv) return Promise.reject(new Error(T('Serveren er ikke sat op.')));
    if (!klientLoefte) {
      klientLoefte = indlaesScript(SDK).then(() => root.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      }));
      klientLoefte.catch(() => { klientLoefte = null; });
    }
    return klientLoefte;
  }
  function dansk(e) {
    const m = (e && e.message) || String(e);
    if (/rate limit|too many/i.test(m)) return T('Der er sendt for mange koder. Vent et par minutter og prøv igen.');
    if (/expired|invalid|otp/i.test(m)) return T('Koden er forkert eller udløbet. Prøv igen, eller få en ny kode.');
    if (/fetch|network/i.test(m)) return T('Ingen forbindelse til serveren. Tjek internettet og prøv igen.');
    return m;
  }
  async function bruger() {
    const sb = await klient();
    const { data } = await sb.auth.getSession();
    return data.session ? data.session.user : null;
  }
  // Kalder en Edge Function og giver serverens danske fejltekst videre.
  async function kald(navn, body) {
    const sb = await klient();
    const { data, error } = await sb.functions.invoke(navn, { body: body || {} });
    if (error) {
      let tekst = error.message;
      try { const j = await error.context.json(); if (j && j.fejl) tekst = j.fejl; } catch (e) { /* ingen JSON */ }
      throw new Error(T(tekst));
    }
    return data;
  }

  const MonaServer = {
    aktiv,
    bruger,
    klient, // til synkronisering (sync.js)
    // Sender en e-mail med en 6-cifret kode (og et link). Opretter brugeren, hvis e-mailen er ny.
    async sendKode(email, navn) {
      const sb = await klient();
      const { error } = await sb.auth.signInWithOtp({ email, options: {
        shouldCreateUser: true, data: navn ? { navn } : undefined,
        emailRedirectTo: location.origin + location.pathname } });
      if (error) throw new Error(dansk(error));
    },
    async bekraeftKode(email, kode) {
      const sb = await klient();
      const { data, error } = await sb.auth.verifyOtp({ email, token: String(kode).replace(/\s/g, ''), type: 'email' });
      if (error) throw new Error(dansk(error));
      return data.user;
    },
    async logUd() { const sb = await klient(); await sb.auth.signOut(); },
    // { email, profil, adgang } for den indloggede bruger, eller null.
    async hent() {
      const u = await bruger(); if (!u) return null;
      const sb = await klient();
      const [p, a] = await Promise.all([
        sb.from('profiler').select('*').eq('id', u.id).maybeSingle(),
        sb.from('adgang').select('*').eq('id', u.id).maybeSingle(),
      ]);
      if (p.error) throw new Error(dansk(p.error));
      if (a.error) throw new Error(dansk(a.error));
      return { email: u.email, profil: p.data, adgang: a.data };
    },
    async gemProfil(felter) {
      const u = await bruger(); if (!u) throw new Error(T('Du er ikke logget ind.'));
      const sb = await klient();
      const { error } = await sb.from('profiler').update(felter).eq('id', u.id);
      if (error) throw new Error(dansk(error));
    },
    async checkout(produkt, samtykke, kode) { return kald('betaling-checkout', kode ? { produkt, samtykke, kode } : { produkt, samtykke }); },
    async portal() { return kald('betaling-portal'); },
    async sletKonto() { const r = await kald('slet-konto'); await this.logUd().catch(() => {}); return r; },
    // Teksten til en seriebog. sti = '<serie>/bog<N>.md'. Smagsprøven (første kapitel) er offentlig;
    // hele bogen kræver login og Premium eller at serien er brugerens gratis serie (tjekkes af Supabase).
    async hentBog(sti, smagsproeve) {
      if (smagsproeve) {
        const r = await fetch(`${C.supabaseUrl}/storage/v1/object/public/smagsproever/${sti}`, { cache: 'no-cache' });
        if (!r.ok) throw new Error(T('Kunne ikke hente bogen ({s})', { s: r.status }));
        return r.text();
      }
      if (!(await bruger())) throw new Error(T('Log ind for at læse hele bogen.'));
      const sb = await klient();
      const { data, error } = await sb.storage.from('boeger').download(sti);
      if (error) {
        if (/not.?found|400|404|403|unauthori/i.test(error.message + (error.status || ''))) throw new Error(T('Hele bogen kræver Mona Plus, eller at serien er din gratis serie.'));
        throw new Error(dansk(error));
      }
      return data.text();
    },
    // Premium-stemme (Azure) til en tekstbid på højst 3000 tegn. Giver en MP3 som Blob.
    async stemme(tekst, stemme) {
      const sb = await klient();
      const { data } = await sb.auth.getSession();
      if (!data.session) throw new Error(T('Log ind for at bruge premium-stemmer.'));
      const r = await fetch(`${C.supabaseUrl}/functions/v1/stemme`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: C.supabaseAnonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tekst, stemme }),
      }).catch(e => { throw new Error(dansk(e)); });
      if (!r.ok) {
        let tekstFejl = 'Der skete en fejl på serveren. Prøv igen om lidt.';
        try { const j = await r.json(); if (j && j.fejl) tekstFejl = j.fejl; } catch (e) { /* ingen JSON */ }
        throw new Error(T(tekstFejl));
      }
      return r.blob();
    },
  };
  root.MonaServer = MonaServer;
})(window);
