// Mona Tool – konto, abonnement og adgang til funktioner (prototype).
// Kontoen gemmes kun i browserens localStorage på denne enhed. Der er ingen server endnu,
// så alt her kan ændres af brugeren selv. Den rigtige kontrol skal ligge på en server (se BETALING.md).
(function (root) {
  'use strict';
  const NOGLE = 'mona-konto';

  const PLANER = {
    gratis: { id: 'gratis', navn: 'Gratis', pris: 0, bogGraense: 3,
      fordele: ['Telefonens eller computerens egen stemme', '3 e-bøger om måneden', 'Én novelleserie gratis', 'Alt gemmes på enheden'] },
    premium: { id: 'premium', navn: 'Premium', pris: 39, interval: 'måned', bogGraense: Infinity,
      fordele: ['Premium AI-stemmer (naturlig dansk oplæsning)', 'Ubegrænset antal e-bøger og lydbøger', 'Synkronisering mellem mobil og pc', 'Alle novelleserier'] },
  };
  // Prisen er en pladsholder mellem 29 og 49 kr. Ret den her.

  const STEMMER = [
    { id: 'enhed', navn: 'Enhedens egen stemme', udbyder: 'Telefon/pc', premium: false,
      note: 'Gratis. Kvaliteten afhænger af telefonen eller computeren.' },
    { id: 'azure-christel', navn: 'Christel', udbyder: 'Azure Neural', premium: true, note: 'Dansk kvindestemme, rolig fortæller.' },
    { id: 'azure-jeppe', navn: 'Jeppe', udbyder: 'Azure Neural', premium: true, note: 'Dansk mandestemme.' },
    { id: 'eleven-fortaeller', navn: 'Fortælleren', udbyder: 'ElevenLabs', premium: true, note: 'Meget naturlig, til romaner og noveller.' },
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
  function erPremium(k, nu = Date.now()) { return !!(k && k.plan === 'premium' && k.premiumTil && k.premiumTil > nu); }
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

  const kerne = { PLANER, STEMMER, maaned, nyKonto, erPremium, plan, bogeBrugt, bogeTilbage, registrerBog,
    harSerie, kanBrugeStemme, aktiverPremium, opsig, ryd };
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
  });
  root.MonaKonto = MonaKonto;

  function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }

  function visOpgrader(grund) {
    const gl = document.getElementById('kontoOpgrader'); if (gl) gl.remove();
    const p = PLANER.premium;
    const m = el(`<div id="kontoOpgrader" class="kModal" role="dialog" aria-modal="true">
      <div class="kBoks">
        <h2>Opgrader til Premium</h2>
        <p class="kGrund"></p>
        <ul>${p.fordele.map(f => `<li>${f}</li>`).join('')}</ul>
        <p class="kPris"><strong>${p.pris} kr.</strong> om ${p.interval}en · kan opsiges når som helst</p>
        <div class="row"><a class="btn primary" href="konto.html#premium">Se Premium</a><button class="btn" data-luk>Ikke nu</button></div>
      </div></div>`);
    m.querySelector('.kGrund').textContent = grund || '';
    m.addEventListener('click', e => { if (e.target === m || e.target.hasAttribute('data-luk')) m.remove(); });
    document.body.appendChild(m);
  }

  // Kontoknap i toppen af alle sider, der indlæser konto.js.
  function visKontoKnap() {
    const h = document.querySelector('header'); if (!h || document.getElementById('kontoKnap')) return;
    const a = el('<a id="kontoKnap" class="kontoKnap" href="konto.html"></a>');
    h.classList.add('medKonto'); h.appendChild(a);
    const opdater = () => {
      const k = lager.hent();
      a.textContent = k ? (erPremium(k) ? '★ ' : '') + (k.navn || 'Min konto') : 'Opret gratis konto';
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
        visOpgrader(`Du har lavet ${PLANER.gratis.bogGraense} e-bøger denne måned, som er grænsen i den gratis udgave. Med Premium kan du lave så mange du vil.`);
        return;
      }
      MonaKonto.brugBog();
    }, true);
  }

  function start() { visKontoKnap(); vagtEpub(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
