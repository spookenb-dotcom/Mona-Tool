// Mona – konto, abonnement og adgang til funktioner.
// Kontoen gemmes i browserens localStorage, så appen også virker uden net. Er serveren sat op (config.js),
// er den lokale konto en kopi: Premium kommer fra serveren (Supabase), som kun betalings-webhooken (Polar) kan ændre.
// Uden server er det en prototype, hvor alt kan ændres af brugeren selv (se BETALING.md og OPSAETNING.md).
(function (root) {
  'use strict';
  const NOGLE = 'mona-konto';

  const PLANER = {
    gratis: { id: 'gratis', navn: 'Gratis', pris: 0, bogGraense: 3,
      fordele: ['Telefonens eller computerens egen stemme', '3 e-bøger om måneden', 'Én novelleserie gratis', 'Fortsæt hvor du slap på mobil og pc'] },
    premium: { id: 'premium', navn: 'Mona Plus', pris: 49, interval: 'måned', prisAar: 399, bogGraense: Infinity,
      fordele: ['Premium AI-stemmer (naturlig oplæsning)', 'Ubegrænset antal e-bøger og lydbøger', 'Alle novelleserier'] },
  };
  // Priserne er besluttet (9. dec. 2026). De rigtige priser står i Polar; ret begge steder, hvis de ændres.

  // Premium-stemmerne er ElevenLabs-stemmer. Lydprøverne er færdige MP3'er (lavet én gang) i den offentlige bucket "lydproever".
  const PROEVE_URL = 'https://aasxuryxuzojzieqfsld.supabase.co/storage/v1/object/public/lydproever/stemmer/';
  const STEMMER = [
    { id: 'enhed', navn: 'Enhedens egen stemme', udbyder: 'Telefon/pc', premium: false,
      note: 'Gratis. Kvaliteten afhænger af telefonen eller computeren.' },
    { id: 'eleven-lily', navn: 'Lily', udbyder: 'ElevenLabs', premium: true, proeve: PROEVE_URL + 'lily.mp3',
      note: 'Britisk kvindestemme, varm og klar. Lydprøve fra Bletchley Park.' },
    { id: 'eleven-sarah', navn: 'Sarah', udbyder: 'ElevenLabs', premium: true, proeve: PROEVE_URL + 'sarah.mp3',
      note: 'Blød kvindestemme, rolig fortæller. Lydprøve fra Pompeji.' },
    { id: 'eleven-daniel', navn: 'Daniel', udbyder: 'ElevenLabs', premium: true, proeve: PROEVE_URL + 'daniel.mp3',
      note: 'Dyb britisk mandestemme. Lydprøve fra London 1666.' },
  ];

  const lager = {
    hent() { try { return JSON.parse(root.localStorage.getItem(NOGLE)) || null; } catch (e) { return null; } },
    gem(k) { root.localStorage.setItem(NOGLE, JSON.stringify(k)); },
    slet() { root.localStorage.removeItem(NOGLE); },
    // Tæller for brugere uden konto, så gratis-grænsen også gælder dem.
    anonym() { try { return JSON.parse(root.localStorage.getItem(NOGLE + '-anonym')) || null; } catch (e) { return null; } },
    gemAnonym(k) { root.localStorage.setItem(NOGLE + '-anonym', JSON.stringify(k)); },
  };

  function maaned(nu) { const d = new Date(nu); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }

  function nyKonto({ navn, email, praeferencer, gratisSerie, voksen, maksHede }, nu = Date.now()) {
    return { navn: (navn || '').trim(), email: (email || '').trim(), oprettet: nu,
      praeferencer: praeferencer || [], gratisSerie: gratisSerie || null, voksen: !!voksen, maksHede: maksHede == null ? 2 : maksHede,
      plan: 'gratis', premiumTil: null, stemme: 'enhed', bogMaaned: maaned(nu), bogAntal: 0 };
  }
  // Operator (test-/ejerkonto) har alt låst op. Med server sættes den kun i databasen; uden server med operator-koden.
  function erPremium(k, nu = Date.now()) { return !!(k && (k.operator || (k.plan === 'premium' && k.premiumTil && k.premiumTil > nu))); }
  function plan(k, nu) { return erPremium(k, nu) ? PLANER.premium : PLANER.gratis; }
  function bogeBrugt(k, nu = Date.now()) { return k && k.bogMaaned === maaned(nu) ? k.bogAntal : 0; }
  function bogeTilbage(k, nu = Date.now()) { return Math.max(0, plan(k, nu).bogGraense - bogeBrugt(k, nu)); }
  function registrerBog(k, nu = Date.now()) {
    const m = maaned(nu); if (k.bogMaaned !== m) { k.bogMaaned = m; k.bogAntal = 0; }
    k.bogAntal++; return k;
  }
  function harSerie(k, serieId, nu) { return erPremium(k, nu) || (k && k.gratisSerie === serieId); }
  function kanBrugeStemme(k, stemmeId, nu) {
    const s = STEMMER.find(s => s.id === stemmeId); return !!s && (!s.premium || erPremium(k, nu));
  }
  function aktiverPremium(k, dage, nu = Date.now()) {
    const fra = erPremium(k, nu) ? k.premiumTil : nu;
    k.plan = 'premium'; k.premiumTil = fra + dage * 864e5; k.opsagt = false; return k;
  }
  function opsig(k) { // beholder Premium til perioden udløber, som et rigtigt abonnement
    k.opsagt = true; return k;
  }
  // Hvis Premium udløber, falder kontoen tilbage til gratis og en premium-stemme skiftes til enhedens.
  function ryd(k, nu = Date.now()) {
    if (k && k.plan === 'premium' && !erPremium(k, nu)) { k.plan = 'gratis'; k.premiumTil = null; k.opsagt = false; }
    if (k && !kanBrugeStemme(k, k.stemme, nu)) k.stemme = 'enhed';
    return k;
  }

  // ---------- Server (Supabase) ----------
  // Lægger profil og adgang fra serveren ind i den lokale konto. Serveren bestemmer Premium.
  // Emner og hede hentes kun, hvis brugeren har givet samtykke til at gemme dem på kontoen.
  function fraServer(lokal, profil, adgang, email) {
    const k = Object.assign(nyKonto({}), lokal || {});
    k.server = true; k.email = email || k.email;
    if (profil) {
      if (profil.navn) k.navn = profil.navn;
      if (profil.gratis_serie) k.gratisSerie = profil.gratis_serie;
      k.voksen = !!profil.voksen;
      if (profil.stemme) k.stemme = profil.stemme;
      k.gemPraeferencer = !!profil.praeferencer_samtykke;
      if (k.gemPraeferencer) {
        if (Array.isArray(profil.praeferencer)) k.praeferencer = profil.praeferencer.slice();
        if (profil.maks_hede != null) k.maksHede = profil.maks_hede;
      }
    }
    const til = adgang ? [adgang.abonnement_til, adgang.aarskort_til].filter(Boolean).map(d => Date.parse(d)) : [];
    const premiumTil = til.length ? Math.max(...til) : null;
    const abonnementTil = adgang && adgang.abonnement_til ? Date.parse(adgang.abonnement_til) : 0;
    k.operator = !!(adgang && adgang.operator);
    k.plan = premiumTil || k.operator ? 'premium' : 'gratis';
    k.premiumTil = premiumTil;
    k.kilde = k.operator ? 'operator' : !premiumTil ? null : abonnementTil === premiumTil ? 'abonnement' : 'aarskort';
    k.opsagt = k.kilde === 'abonnement' ? !!adgang.opsagt : false;
    // kunde_id/abonnement_id (Polar). De gamle stripe_*-navne læses også, indtil databasen er opdateret.
    k.harBetaling = !!(adgang && (adgang.kunde_id || adgang.stripe_customer_id));
    k.loebendeAbonnement = !!(adgang && (adgang.abonnement_id || adgang.stripe_subscription_id) && abonnementTil > Date.now());
    if (!k.voksen && k.maksHede > 2) k.maksHede = 2;
    return k;
  }
  // Det, der må sendes til tabellen `profiler`. Følsomme valg kun med samtykke; uden samtykke sendes null,
  // så databasen sletter dem.
  function tilServerProfil(k, nu = Date.now()) {
    const p = { navn: (k.navn || '').slice(0, 80), voksen: !!k.voksen, stemme: k.stemme || 'enhed' };
    if (k.gratisSerie) p.gratis_serie = k.gratisSerie;
    if (k.gemPraeferencer) {
      p.praeferencer_samtykke = new Date(k.samtykkeTid || nu).toISOString();
      p.praeferencer = (k.praeferencer || []).slice(0, 40); p.maks_hede = k.maksHede == null ? 2 : k.maksHede;
    } else { p.praeferencer_samtykke = null; p.praeferencer = null; p.maks_hede = null; }
    return p;
  }

  // Operator-kode til prototypen (uden server). Kun SHA-256 af koden står her, ikke selve koden.
  const OPERATOR_SALT = 'mona-tool-operator:';
  const OPERATOR_HASH = 'b5d37a3dfc49cd040d1794a9581437dae8a1ee4e983b2aa3b5cbc26eb5e91bd2';
  // Tilgivende: store/små bogstaver, mellemrum, punktum og bindestreger er ligegyldige.
  function normaliserKode(kode) {
    const tegn = String(kode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return (tegn.match(/.{1,4}/g) || []).join('-');
  }

  const kerne = { PLANER, STEMMER, maaned, nyKonto, erPremium, plan, bogeBrugt, bogeTilbage, registrerBog,
    harSerie, kanBrugeStemme, aktiverPremium, opsig, ryd, fraServer, tilServerProfil,
    OPERATOR_SALT, OPERATOR_HASH, normaliserKode };
  if (typeof module !== 'undefined' && module.exports) { module.exports = kerne; return; }

  // ---------- Browser-API ----------
  const MonaKonto = Object.assign({}, kerne, {
    hent() { const k = lager.hent(); if (k) { ryd(k); lager.gem(k); } return k; },
    gem(k) { lager.gem(k); root.dispatchEvent(new CustomEvent('mona-konto', { detail: k })); },
    slet() { lager.slet(); root.dispatchEvent(new CustomEvent('mona-konto', { detail: null })); },
    // Uden konto gælder gratis-reglerne, men tælleren gemmes i en anonym konto-stub.
    aktuel() { return this.hent() || Object.assign(lager.anonym() || nyKonto({}), { anonym: true }); },
    kan(funktion) {
      const k = this.aktuel();
      if (funktion === 'premiumStemmer' || funktion === 'sync') return erPremium(k);
      if (funktion === 'nyBog') return bogeTilbage(k) > 0;
      return true;
    },
    // Til lydbogsdelen: hvilken stemme skal bruges? Returnerer altid en stemme brugeren har adgang til.
    valgtStemme() { const k = this.aktuel(); return STEMMER.find(s => s.id === (kanBrugeStemme(k, k.stemme) ? k.stemme : 'enhed')); },
    brugBog() { const k = this.aktuel(); registrerBog(k); if (k.anonym) lager.gemAnonym(k); else this.gem(k); },
    // Ny konto arver det, brugeren allerede har brugt denne måned uden konto.
    opret(data) {
      const k = nyKonto(data), a = lager.anonym();
      if (a && a.bogMaaned === k.bogMaaned) k.bogAntal = a.bogAntal;
      this.gem(k); return k;
    },
    visOpgrader,
    // Slår operator til på denne enhed, hvis koden passer. Kun i prototypen: med server styres operator i databasen.
    async aktiverOperator(kode) {
      if (root.MonaServer && root.MonaServer.aktiv) throw new Error(T('Operator gives på serveren. Se OPSAETNING.md under "Operator".'));
      const data = new TextEncoder().encode(OPERATOR_SALT + normaliserKode(kode));
      const hash = [...new Uint8Array(await root.crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');
      if (hash !== OPERATOR_HASH) return false;
      const k = this.hent() || this.opret({ navn: 'Operator', voksen: true, maksHede: 5 });
      k.operator = true; k.voksen = true; this.gem(k); return true;
    },
    slaaOperatorFra() { const k = this.hent(); if (k) { k.operator = false; this.gem(k); } },
  });
  root.MonaKonto = MonaKonto;

  function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }

  function visOpgrader(grund) {
    const gl = document.getElementById('kontoOpgrader'); if (gl) gl.remove();
    const p = PLANER.premium;
    const m = el(`<div id="kontoOpgrader" class="kModal" role="dialog" aria-modal="true">
      <div class="kBoks">
        <h2>${T('Opgrader til {p}', { p: p.navn })}</h2>
        <p class="kGrund"></p>
        <ul>${p.fordele.map(f => `<li>${T(f)}</li>`).join('')}</ul>
        <p class="kPris">${T('<strong>{p} kr.</strong> om måneden · kan opsiges når som helst<br>eller <strong>{a} kr.</strong> for et helt år', { p: p.pris, a: p.prisAar })}</p>
        <div class="row"><a class="btn primary" href="konto.html#premium">${T('Se {p}', { p: p.navn })}</a><button class="btn" data-luk>${T('Ikke nu')}</button></div>
      </div></div>`);
    m.querySelector('.kGrund').textContent = grund || '';
    m.addEventListener('click', e => { if (e.target === m || e.target.hasAttribute('data-luk')) m.remove(); });
    document.body.appendChild(m);
  }

  // Kontoknap i toppen af alle sider, der indlæser konto.js.
  function visKontoKnap() {
    const h = document.querySelector('header'); if (!h || document.getElementById('kontoKnap')) return;
    if (document.querySelector('.kHead, .monaNav')) return; // navigationen har allerede en Konto-fane // på selve kontosiden: ingen knap, der peger på siden selv
    const a = el('<a id="kontoKnap" class="kontoKnap" href="konto.html"></a>');
    h.classList.add('medKonto'); h.appendChild(a);
    const opdater = () => {
      const k = lager.hent();
      a.textContent = k ? (erPremium(k) ? '★ ' : '') + (k.navn || T('Min konto')) : T('Opret gratis konto');
      a.classList.toggle('premium', erPremium(k));
    };
    opdater(); root.addEventListener('mona-konto', opdater); root.addEventListener('storage', opdater);
  }

  // Scanneren: tjek gratis-grænsen før "Lav e-bog". Lytter i capture-fasen, så app.js ikke skal ændres.
  function vagtEpub() {
    if (!document.getElementById('epub')) return;
    document.addEventListener('click', e => {
      if (!e.target.closest || !e.target.closest('#epub')) return;
      const harTekst = [...document.querySelectorAll('#pages .text')].some(t => t.value.trim());
      if (!harTekst) return; // app.js siger selv at der mangler tekst
      if (!MonaKonto.kan('nyBog')) {
        e.preventDefault(); e.stopImmediatePropagation();
        visOpgrader(T('Du har lavet {n} e-bøger denne måned, som er grænsen i den gratis udgave. Med Premium kan du lave så mange du vil.', { n: PLANER.gratis.bogGraense }));
        return;
      }
      MonaKonto.brugBog();
    }, true);
  }

  function start() { visKontoKnap(); vagtEpub(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
