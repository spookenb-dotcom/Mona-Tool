// Mona Tool – siden "Min konto": oprettelse, serier, anbefalinger, stemmer og abonnement.
'use strict';
(function () {
  const $ = s => document.querySelector(s);
  const K = MonaKonto, KAT = MonaKatalog, S = window.MonaServer;
  const server = !!(S && S.aktiv); // false: prototype uden server (config.js er tom)
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kladde = { praeferencer: [], gratisSerie: null, voksen: false, maksHede: 2, gemPraeferencer: false };
  let loggetInd = false;
  function besked(tekst, fejl) { const b = $('#kBesked'); if (!b) return; b.textContent = tekst || ''; b.hidden = !tekst; b.classList.toggle('fejl', !!fejl); }

  // ---------- Fælles byggeklodser ----------
  function chips(boks, valgte, onSkift) {
    boks.innerHTML = KAT.GRUPPER.map(g => `<div class="ordGruppe"><h4>${esc(g.navn)}</h4><div class="chips">` +
      KAT.NOEGLEORD.filter(k => k.gruppe === g.id).map(k =>
        `<button type="button" class="chip${valgte.includes(k.id) ? ' valgt' : ''}" data-id="${k.id}" aria-pressed="${valgte.includes(k.id)}">${esc(k.navn)}</button>`).join('') +
      '</div></div>').join('');
    boks.onclick = e => {
      const b = e.target.closest('.chip'); if (!b) return;
      const i = valgte.indexOf(b.dataset.id);
      if (i < 0) valgte.push(b.dataset.id); else valgte.splice(i, 1);
      b.classList.toggle('valgt', i < 0); b.setAttribute('aria-pressed', i < 0);
      onSkift(valgte);
    };
  }
  // Hedeskyder 0–5. Uden 18+ kan den højst stå på 2.
  function hedeVaelger(boks, tilstand, onSkift) {
    const maks = tilstand.voksen ? 5 : KAT.VOKSEN_FRA - 1;
    if (tilstand.maksHede > maks) tilstand.maksHede = maks;
    boks.innerHTML = `<label>Hvor meget hede må der være? <strong class="hTal"></strong>
      <input type="range" min="0" max="5" step="1" value="${tilstand.maksHede}"></label>
      <p class="hint hTekst"></p>`;
    const r = boks.querySelector('input'), vis = () => {
      boks.querySelector('.hTal').textContent = 'højst ' + r.value;
      boks.querySelector('.hTekst').textContent = KAT.HEDE[r.value] + (!tilstand.voksen ? '. Hede 3–5 kræver, at du er fyldt 18.' : '');
    };
    r.oninput = () => { if (+r.value > maks) r.value = maks; tilstand.maksHede = +r.value; vis(); onSkift(); };
    vis();
  }
  function filter(k) { return { maksHede: k.maksHede, voksen: k.voksen }; }

  function serieKort(s, { knap, maerke, praef } = {}) {
    const fælles = (s.noegleord || []).filter(k => (praef || []).includes(k));
    return `<div class="serie" data-id="${s.id}" style="--s:${s.farve}">
      <div class="omslag"><span>${esc(s.titel)}</span></div>
      <div class="sInfo">
        <div class="sTop"><strong>${esc(s.titel)}</strong>${maerke ? `<span class="maerke">${maerke}</span>` : ''}</div>
        <p class="hint">${esc(s.epoke)} · hede ${KAT.hedeTekst(s.hede)} · ${esc(s.tone)}</p>
        <p>${esc(s.beskrivelse)}</p>
        <p class="hint">${s.noegleord.map(k => fælles.includes(k) ? `<b>${esc(KAT.ordNavn(k))}</b>` : esc(KAT.ordNavn(k))).join(', ')}</p>
        ${knap || ''}
      </div></div>`;
  }
  function eksempelNote() { return KAT.UDKAST ? '<p class="hint eksempel">Serierne er i udkast. Indtil videre er kun første bog af Isens folk skrevet.</p>' : ''; }
  // Knapper til de bøger, der er skrevet. Ejer man serien, får man hele bogen, ellers første kapitel.
  function bogKnapper(s, ejer) {
    const b = s.boeger || [];
    if (!b.length) return '<p class="hint">4–6 bøger · første bog er under skrivning</p>';
    return '<div class="row">' + b.map(x => `<button class="btn${ejer ? ' primary' : ''}" data-laes="${s.id}" data-nr="${x.nr}"${ejer ? '' : ' data-smag="1"'}>${ejer ? `📖 Læs bog ${x.nr}: ${esc(x.titel)}` : `Læs første kapitel gratis`}</button>`).join('') +
      `</div><p class="hint">${b.length} af ${s.antalBoeger || '4–6'} bøger udgivet · med historiske billeder · kan læses højt</p><p class="hint laesStatus" data-status="${s.id}"></p>`;
  }
  async function laesBog(knap) {
    const s = KAT.SERIER.find(x => x.id === knap.dataset.laes);
    const st = document.querySelector(`[data-status="${s.id}"]`);
    const vis = t => { if (st) st.textContent = t; };
    knap.disabled = true;
    try {
      const id = await window.MonaSerier.aabn(s, Number(knap.dataset.nr), { smagsproeve: !!knap.dataset.smag, status: vis });
      location.href = 'laeser.html#bog=' + id;
    } catch (e) {
      vis('Bogen kunne ikke åbnes: ' + e.message + '. Kræver internet første gang.');
      knap.disabled = false;
    }
  }
  document.addEventListener('click', e => { const k = e.target.closest('[data-laes]'); if (k) laesBog(k); });
  function anbefalinger(k) {
    const serier = KAT.anbefal(KAT.SERIER, k.praeferencer, [k.gratisSerie], filter(k)).filter(s => s.point > 0).slice(0, 3);
    const klassikere = KAT.anbefal(KAT.KLASSIKERE, k.praeferencer).filter(b => b.point > 0).slice(0, 4);
    const premium = K.erPremium(k);
    let h = '';
    if (serier.length) {
      h += '<h3>Serier</h3><div class="serier">' + serier.map(s => serieKort(s, { praef: k.praeferencer,
        maerke: premium ? 'Inkluderet' : 'Første kapitel gratis',
        knap: premium ? '' : '<a class="btn" href="#premium">Hele serien med Premium</a>' })).join('') + '</div>';
    }
    if (klassikere.length) {
      h += '<h3>Klassikere du frit må scanne</h3><p class="hint">Ophavsretten er udløbet, så du må scanne dem og lave din egen e-bog og lydbog.</p><ul class="klassikere">' +
        klassikere.map(b => `<li><strong>${esc(b.titel)}</strong> af ${esc(b.forfatter)} <span class="hint">· ${b.noegleord.map(KAT.ordNavn).join(', ')}</span></li>`).join('') + '</ul>';
    }
    return (h || '<p class="hint">Vælg flere emner for at få anbefalinger.</p>') + eksempelNote();
  }

  // ---------- Oprettelse ----------
  let trin = 1;
  function visTrin(t) {
    trin = t;
    document.querySelectorAll('#opret .side').forEach(s => { s.hidden = +s.dataset.side !== t; });
    document.querySelectorAll('#opret .trin span').forEach(s => { s.classList.toggle('aktiv', +s.dataset.t <= t); });
    if (t === 3) visSerieValg();
    const f = $(`#opret [data-side="${t}"] input, #opret [data-side="${t}"] button`); if (f) f.focus();
  }
  function visSerieValg() {
    const liste = KAT.anbefal(KAT.SERIER, kladde.praeferencer, [], filter(kladde));
    if (kladde.gratisSerie && !liste.some(s => s.id === kladde.gratisSerie)) kladde.gratisSerie = null;
    const kort = s => serieKort(s, { praef: kladde.praeferencer,
      maerke: s.point ? `${s.point} match` : '',
      knap: `<button class="btn vaelg${kladde.gratisSerie === s.id ? ' primary' : ''}" data-serie="${s.id}">${kladde.gratisSerie === s.id ? '✓ Valgt' : 'Vælg gratis'}</button>` });
    const top = liste.slice(0, 3), resten = liste.slice(3);
    $('#oSerier').innerHTML = top.map(kort).join('') +
      (resten.length ? `<details class="laaste"${resten.some(s => s.id === kladde.gratisSerie) ? ' open' : ''}><summary>Se alle ${liste.length} serier</summary><div class="serier">${resten.map(kort).join('')}</div></details>` : '') +
      (liste.length < KAT.SERIER.length ? `<p class="hint">${KAT.SERIER.length - liste.length === 1 ? '1 serie er' : (KAT.SERIER.length - liste.length) + ' serier er'} skjult på grund af hede-valget.</p>` : '') + eksempelNote();
    $('#oOpret').disabled = !kladde.gratisSerie;
  }
  function startOprettelse() {
    $('#opret').hidden = false; $('#konto').hidden = true;
    const ordKnap = () => { $('#oOrdNaeste').textContent = kladde.praeferencer.length ? 'Næste' : 'Spring over'; };
    chips($('#oOrd'), kladde.praeferencer, ordKnap); ordKnap();
    $('#oVoksen').onchange = () => { kladde.voksen = $('#oVoksen').checked; hedeVaelger($('#oHede'), kladde, () => {}); };
    $('#oGemPraefBoks').hidden = !server;
    $('#oGemPraef').onchange = () => { kladde.gemPraeferencer = $('#oGemPraef').checked; };
    $('#oEmailLabel').firstChild.textContent = server ? 'E-mail (bruges til at logge ind) ' : 'E-mail (valgfri) ';
    $('#oLagerHint').textContent = server
      ? 'Vi sender en kode til din e-mail, så du kan logge ind på mobil og pc. Ingen adgangskode.'
      : 'Kontoen gemmes kun på denne enhed, indtil Mona Tool får en server.';
    $('#oLoginLink').hidden = !server || loggetInd;
    $('#oLoginLink').onclick = e => { e.preventDefault(); visLogin({ tilstand: 'login' }); };
    hedeVaelger($('#oHede'), kladde, () => {});
    $('#opret').onclick = e => {
      if (e.target.closest('[data-naeste]')) {
        if (trin === 1 && !$('#oNavn').value.trim()) { $('#oNavn').focus(); $('#oNavn').classList.add('fejl'); return; }
        if (trin === 1 && server && !loggetInd && !/^\S+@\S+\.\S+$/.test($('#oEmail').value.trim())) { $('#oEmail').focus(); $('#oEmail').classList.add('fejl'); return; }
        visTrin(trin + 1);
      } else if (e.target.closest('[data-tilbage]')) visTrin(trin - 1);
      const v = e.target.closest('[data-serie]');
      if (v) { kladde.gratisSerie = v.dataset.serie; visSerieValg(); }
    };
    $('#oNavn').oninput = () => $('#oNavn').classList.remove('fejl');
    $('#oEmail').oninput = () => $('#oEmail').classList.remove('fejl');
    $('#oOpret').onclick = () => {
      // Med server: bekræft e-mailen med en kode først. Kontoen oprettes, når koden er tastet.
      if (server && !loggetInd) return visLogin({ tilstand: 'opret', email: $('#oEmail').value.trim(), navn: $('#oNavn').value.trim() });
      fuldfoerOprettelse();
    };
    $('#oFaerdig').onclick = visKonto;
    visTrin(1);
  }

  async function fuldfoerOprettelse() {
    const k = K.opret({ navn: $('#oNavn').value, email: $('#oEmail').value, praeferencer: kladde.praeferencer.slice(), gratisSerie: kladde.gratisSerie, voksen: kladde.voksen, maksHede: kladde.maksHede });
    if (server && loggetInd) {
      k.gemPraeferencer = kladde.gemPraeferencer; k.samtykkeTid = Date.now(); k.server = true; K.gem(k);
      try { await S.gemProfil(K.tilServerProfil(k)); await synk(); } catch (e) { besked('Kontoen er oprettet, men kunne ikke gemmes på serveren: ' + e.message, true); }
    }
    $('#login').hidden = true; $('#opret').hidden = false;
    $('#oVelkommen').textContent = k.navn;
    $('#oAnbefalet').innerHTML = anbefalinger(K.hent() || k);
    visTrin(4);
  }

  // ---------- Login med e-mail-kode ----------
  let loginTilstand = 'login';
  function visLogin({ tilstand, email, navn }) {
    loginTilstand = tilstand;
    $('#login').hidden = false; $('#opret').hidden = true; $('#konto').hidden = true;
    $('#lTitel').textContent = tilstand === 'opret' ? 'Bekræft din e-mail' : tilstand === 'gem' ? 'Gem din konto' : 'Log ind';
    $('#lTekst').textContent = tilstand === 'opret'
      ? 'Vi har sendt en kode til din e-mail. Tast den her for at oprette kontoen.'
      : tilstand === 'gem' ? 'Få en kode på e-mail. Så gemmes din konto, din gratis serie og dit abonnement, og du kan logge ind på andre enheder.'
        : 'Skriv din e-mail, så sender vi en kode. Du skal ikke huske nogen adgangskode.';
    $('#lEmail').value = email || $('#lEmail').value || '';
    $('#lKodeBoks').hidden = true; $('#lKode').value = ''; $('#lFejl').textContent = '';
    $('#lEmail').dataset.navn = navn || '';
    if (tilstand === 'opret' && email) sendKode(); else $('#lEmail').focus();
  }
  async function sendKode() {
    const email = $('#lEmail').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { $('#lFejl').textContent = 'Skriv en gyldig e-mail.'; $('#lEmail').focus(); return; }
    $('#lSend').disabled = true; $('#lFejl').textContent = 'Sender kode …';
    try {
      await S.sendKode(email, $('#lEmail').dataset.navn || undefined);
      $('#lKodeBoks').hidden = false; $('#lFejl').textContent = `Koden er sendt til ${email}. Den virker i en time. Tjek også spam.`;
      $('#lKode').focus();
    } catch (e) { $('#lFejl').textContent = e.message; }
    finally { $('#lSend').disabled = false; }
  }
  async function bekraeftKode() {
    $('#lLogInd').disabled = true; $('#lFejl').textContent = 'Tjekker koden …';
    try { await S.bekraeftKode($('#lEmail').value.trim(), $('#lKode').value); await efterLogin(); }
    catch (e) { $('#lFejl').textContent = e.message; }
    finally { $('#lLogInd').disabled = false; }
  }
  async function efterLogin() {
    loggetInd = true; $('#login').hidden = true;
    if (loginTilstand === 'opret') return fuldfoerOprettelse();
    const data = await S.hent(), lokal = K.hent();
    if (data && data.profil && data.profil.gratis_serie) { await synk(data); return visKonto(); }
    if (lokal && lokal.gratisSerie) { // konto lavet på enheden før login: gem den på serveren
      const k = K.fraServer(lokal, null, data && data.adgang, data && data.email); K.gem(k);
      await S.gemProfil(K.tilServerProfil(k)).catch(e => besked(e.message, true));
      await synk(); return visKonto();
    }
    // Ny bruger, som endnu ikke har valgt serie: fortsæt oprettelsen fra trin 2.
    $('#oNavn').value = (data && data.profil && data.profil.navn) || $('#oNavn').value;
    $('#oEmail').value = data ? data.email : '';
    startOprettelse(); visTrin(2);
  }
  // Hent profil og adgang fra serveren og læg dem i den lokale konto (som også virker uden net).
  async function synk(data) {
    if (!server) return K.hent();
    data = data || await S.hent();
    if (!data) return null;
    const k = K.fraServer(K.hent(), data.profil, data.adgang, data.email);
    K.gem(k); loggetInd = true; return k;
  }
  let gemTimer = null;
  function gemPaaServer(k) {
    if (!server || !loggetInd || !k || !k.server) return;
    clearTimeout(gemTimer);
    gemTimer = setTimeout(() => S.gemProfil(K.tilServerProfil(k)).catch(e => besked('Kunne ikke gemme på serveren: ' + e.message, true)), 600);
  }

  // ---------- Kontoen ----------
  function datoTekst(ms) { return new Date(ms).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' }); }

  function visKonto() {
    const k = K.hent(); if (!k) return startOprettelse();
    $('#opret').hidden = true; $('#konto').hidden = false;
    const premium = K.erPremium(k), plan = K.plan(k);
    $('#kNavn').textContent = k.navn || 'læser';
    $('#kEmail').textContent = k.email || '';
    visLoginStatus(k);
    $('#kPlan').textContent = k.operator ? '★ Operator' : premium ? '★ ' + K.PLANER.premium.navn : 'Gratis';
    $('#kPlan').classList.toggle('premium', premium);
    $('#kStatus').textContent = k.operator ? 'Operator-adgang: alle funktioner, serier og stemmer er låst op til test.' : premium
      ? `${K.PLANER.premium.navn} ${k.kilde === 'aarskort' ? 'er betalt til' : k.opsagt ? 'er opsagt og slutter' : 'fornyes'} ${datoTekst(k.premiumTil)}. Ubegrænsede e-bøger.`
      : `Du har lavet ${K.bogeBrugt(k)} af ${plan.bogGraense} gratis e-bøger denne måned.`;

    visSerier(k);

    const praef = k.praeferencer.slice();
    chips($('#kOrd'), praef, v => { const kk = K.hent(); kk.praeferencer = v.slice(); K.gem(kk); visSerier(kk); gemPaaServer(kk); });
    const hede = { voksen: !!k.voksen, maksHede: k.maksHede == null ? 2 : k.maksHede };
    const gemHede = () => { const kk = K.hent(); kk.voksen = hede.voksen; kk.maksHede = hede.maksHede; K.gem(kk); gemPaaServer(kk); };
    $('#kGemPraefBoks').hidden = !(server && loggetInd);
    $('#kGemPraef').checked = !!k.gemPraeferencer;
    $('#kGemPraef').onchange = () => {
      const kk = K.hent(); kk.gemPraeferencer = $('#kGemPraef').checked; kk.samtykkeTid = Date.now(); K.gem(kk);
      gemPaaServer(kk);
      besked(kk.gemPraeferencer ? 'Dine emner gemmes nu på din konto.' : 'Dine emner er slettet fra serveren og ligger kun på denne enhed.');
    };
    hedeVaelger($('#kHede'), hede, () => { gemHede(); visSerier(K.hent()); });
    $('#kVoksen').checked = hede.voksen;
    $('#kVoksen').onchange = () => { hede.voksen = $('#kVoksen').checked; hedeVaelger($('#kHede'), hede, () => { gemHede(); visSerier(K.hent()); }); gemHede(); visSerier(K.hent()); };

    visStemmer(k);
    visPlaner(k);

    $('#kSync').checked = premium && !!k.sync; $('#kSync').disabled = !premium;
    $('#kSyncHint').textContent = !premium ? 'Kræver ' + K.PLANER.premium.navn + '.'
      : server && loggetInd ? 'Din konto, serie og dit abonnement følger dig allerede, når du logger ind. Synkronisering af selve bøgerne kommer senere.'
        : 'Prototype: der er endnu ingen server at synkronisere med. Valget huskes til den er klar.';
    $('#kSync').onchange = () => { const kk = K.hent(); kk.sync = $('#kSync').checked; K.gem(kk); };
  }

  function visSerier(k) {
    // Serier: gratis-serien først, derefter resten (låst uden Premium).
    const synlige = KAT.anbefal(KAT.SERIER, k.praeferencer, [], filter(k));
    const egne = KAT.SERIER.filter(s => s.id === k.gratisSerie).concat(synlige.filter(s => s.id !== k.gratisSerie && K.harSerie(k, s.id)));
    const laaste = synlige.filter(s => !K.harSerie(k, s.id));
    $('#kSerier').innerHTML = egne.map(s => serieKort(s, { praef: k.praeferencer,
      maerke: s.id === k.gratisSerie ? 'Din gratis serie' : 'Premium',
      knap: bogKnapper(s, true) })).join('') +
      (laaste.length ? `<details class="laaste"><summary>${laaste.length} serier mere: første kapitel gratis, hele serien med Premium</summary><div class="serier">` +
        laaste.map(s => serieKort(s, { praef: k.praeferencer, maerke: '🔒 Premium', knap: (s.boeger || []).length ? bogKnapper(s, false) : '' })).join('') + '</div></details>' : '') + eksempelNote();

    $('#kAnbefalet').innerHTML = anbefalinger(k);

  }

  function visStemmer(k) {
    const premium = K.erPremium(k);
    $('#kStemmer').innerHTML = K.STEMMER.map(s => {
      const laast = s.premium && !premium, valgt = k.stemme === s.id;
      return `<div class="stemme${valgt ? ' valgt' : ''}${laast ? ' laast' : ''}">
        <div><strong>${esc(s.navn)}</strong> <span class="hint">· ${esc(s.udbyder)}</span>${s.premium ? ' <span class="maerke">Premium</span>' : ''}<br><span class="hint">${esc(s.note)}</span></div>
        <div class="row"><button class="btn" data-proev="${s.id}">▶ Prøv</button>
        ${laast ? `<button class="btn" data-laas="${s.id}">🔒 Lås op</button>` : `<button class="btn${valgt ? ' primary' : ''}" data-stemme="${s.id}">${valgt ? '✓ Valgt' : 'Vælg'}</button>`}</div>
      </div>`;
    }).join('');
    $('#kStemmeHint').textContent = '';
    $('#kStemmer').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.stemme) { const kk = K.hent(); kk.stemme = b.dataset.stemme; K.gem(kk); visStemmer(kk); gemPaaServer(kk); }
      else if (b.dataset.laas) K.visOpgrader('Premium-stemmerne lyder som en rigtig oplæser og gør lydbøgerne meget behageligere at lytte til.');
      else if (b.dataset.proev) proev(b.dataset.proev);
    };
  }

  const PROEVETEKST = 'Det var en kold vinter i Ribe, og isen lå tyk på åen.';
  function proev(id) {
    const s = K.STEMMER.find(s => s.id === id);
    if (s.premium) {
      // Rigtig version: afspil en færdig lydprøve (fx stemmer/azure-christel.mp3) lavet én gang på serveren.
      $('#kStemmeHint').textContent = `Lydprøve af ${s.navn} (${s.udbyder}) kommer, når premium-stemmerne er koblet på. Prototype.`;
      return;
    }
    if (!('speechSynthesis' in window)) { $('#kStemmeHint').textContent = 'Denne browser kan ikke læse op.'; return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(PROEVETEKST); u.lang = 'da-DK';
    const dansk = speechSynthesis.getVoices().find(v => /^da/i.test(v.lang));
    if (dansk) u.voice = dansk;
    $('#kStemmeHint').textContent = dansk ? `Afspiller med ${dansk.name}.` : 'Der er ingen dansk stemme på enheden, så en anden stemme bruges. Installér dansk tale i telefonens eller Windows\' indstillinger.';
    speechSynthesis.speak(u);
  }

  function visLoginStatus(k) {
    const boks = $('#kLogin');
    if (!server) { boks.innerHTML = ''; return; }
    if (loggetInd) {
      boks.innerHTML = `<p class="hint">Logget ind som <strong>${esc(k.email || '')}</strong> · <a href="#" id="kLogUd">Log ud</a></p>`;
      $('#kLogUd').onclick = async e => {
        e.preventDefault(); await S.logUd().catch(() => {}); loggetInd = false;
        const kk = K.hent(); if (kk) { kk.server = false; kk.operator = false; kk.plan = 'gratis'; kk.premiumTil = null; kk.kilde = null; K.gem(kk); }
        visKonto();
      };
    } else {
      boks.innerHTML = `<p class="kAdvar">Kontoen er kun gemt på denne enhed. <button class="btn" id="kGem">Log ind eller gem kontoen</button></p>`;
      $('#kGem').onclick = () => visLogin({ tilstand: 'gem', email: k.email, navn: k.navn });
    }
  }

  function datoKort(ms) { return new Date(ms).toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function visPlaner(k) {
    const premium = K.erPremium(k), P = K.PLANER.premium, G = K.PLANER.gratis;
    let knapper = '';
    if (server && !loggetInd) {
      knapper = '<p class="hint">Log ind for at købe, så dit abonnement følger dig på alle enheder.</p><button class="btn primary" id="kLogIndKoeb">Log ind</button>';
    } else if (k.operator) {
      knapper = '<p class="hint">Operator: alt er låst op, og der skal ikke betales.</p>' +
        (server ? '' : '<button class="btn" id="kOperatorFra">Slå operator fra</button>');
    } else if (premium && k.kilde === 'abonnement') {
      knapper = `<p class="hint">${k.opsagt ? 'Opsagt. Stopper' : 'Fornyes automatisk'} ${datoKort(k.premiumTil)}.</p>` +
        `<button class="btn" id="kAdministrer">${server ? 'Administrer abonnement' : k.opsagt ? 'Genoptag' : 'Opsig'}</button>`;
    } else {
      const forlaeng = premium && k.kilde === 'aarskort';
      knapper = (forlaeng ? `<p class="hint">Betalt til ${datoKort(k.premiumTil)}. Fornyes ikke automatisk.</p>` : '') +
        `<label class="check kSamtykke"><input type="checkbox" id="kSamtykke"><span>Jeg accepterer <a href="handelsbetingelser.html" target="_blank">handelsbetingelserne</a> og at ${esc(P.navn)} starter med det samme, så fortrydelsesretten bortfalder.</span></label>` +
        (forlaeng ? '' : `<button class="btn primary" data-koeb="maaned">${P.pris} kr. om måneden</button><p class="hint kMetode">Kort, Apple Pay eller Google Pay. Kan opsiges når som helst.</p>`) +
        `<button class="btn${forlaeng ? ' primary' : ''}" data-koeb="aar">${forlaeng ? `Forlæng et år: ${P.prisAar} kr.` : `${P.prisAar} kr. for et år`}</button><p class="hint kMetode">Også MobilePay. Betales én gang og fornyes ikke.</p>` +
        (k.harStripe && server ? '<p class="hint"><a href="#" id="kKvitteringer">Se kvitteringer</a></p>' : '');
    }
    $('#kPlaner').innerHTML = `
      <div class="plan${premium ? '' : ' aktiv'}"><h3>${G.navn}${premium ? '' : ' <span class="maerke">Din plan</span>'}</h3>
        <p class="pris"><strong>0 kr.</strong></p><ul>${G.fordele.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>
      <div class="plan pp${premium ? ' aktiv' : ''}"><h3>${esc(P.navn)}${premium ? ' <span class="maerke">Din plan</span>' : ''}</h3>
        <p class="pris"><strong>${P.pris} kr.</strong> / måned <span class="hint">eller ${P.prisAar} kr. / år</span></p>
        <ul>${P.fordele.map(f => `<li>${esc(f)}</li>`).join('')}</ul>${knapper}</div>`;
    $('#kDemoHint').textContent = MonaBetaling.TILSTAND === 'demo' ? 'Prototype: betalingen er en test, og der trækkes ingen penge.' : 'Betaling sker sikkert hos Stripe. Mona Tool ser aldrig dine kortoplysninger. Sælger: The Social Blanket, CVR 46900006.';

    const of = $('#kOperatorFra'); if (of) of.onclick = () => { K.slaaOperatorFra(); visKonto(); besked('Operator er slået fra på denne enhed.'); };
    const li = $('#kLogIndKoeb'); if (li) li.onclick = () => visLogin({ tilstand: 'gem', email: k.email, navn: k.navn });
    $('#kPlaner').querySelectorAll('[data-koeb]').forEach(b => b.onclick = async () => {
      if (!$('#kSamtykke').checked) { besked('Sæt flueben ved handelsbetingelserne først.', true); $('#kSamtykke').focus(); return; }
      b.disabled = true; besked(server ? 'Åbner Stripes betalingsside …' : '');
      try {
        const r = await MonaBetaling.koeb(P, b.dataset.koeb, true);
        if (r.ok) { const kk = K.hent(); K.aktiverPremium(kk, r.dage); kk.kilde = b.dataset.koeb === 'aar' ? 'aarskort' : 'abonnement'; K.gem(kk); besked(''); visKonto(); }
        else if (!r.omdirigerer) besked('');
      } catch (e) { besked(e.message, true); }
      finally { b.disabled = false; }
    });
    const adm = $('#kAdministrer'), kv = $('#kKvitteringer');
    const portal = async e => {
      if (e) e.preventDefault();
      if (!server) { // prototype: opsig/genoptag lokalt
        const kk = K.hent();
        if (kk.opsagt) kk.opsagt = false;
        else { if (!confirm('Opsig? Du beholder ' + P.navn + ' til perioden udløber.')) return; K.opsig(kk); }
        K.gem(kk); return visKonto();
      }
      besked('Åbner Stripes kundeportal …');
      try { await MonaBetaling.administrer(); } catch (err) { besked(err.message, true); }
    };
    if (adm) adm.onclick = portal;
    if (kv) kv.onclick = portal;
  }

  $('#kSlet') && ($('#kSlet').onclick = async () => {
    if (server && loggetInd) {
      if (!confirm('Slet din konto permanent? Et løbende abonnement stoppes, og din gratis serie og dine valg slettes. Det kan ikke fortrydes.')) return;
      try { await S.sletKonto(); loggetInd = false; } catch (e) { besked('Kontoen kunne ikke slettes: ' + e.message, true); return; }
    } else if (!confirm('Slet kontoen på denne enhed?')) return;
    K.slet(); Object.assign(kladde, { praeferencer: [], gratisSerie: null, voksen: false, maksHede: 2 }); $('#oVoksen').checked = false; startOprettelse();
  });

  // Efter Stripe: vent på at serveren har fået Stripes besked (webhook), som regel få sekunder.
  async function efterBetaling(status) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (status === 'annulleret') return besked('Betalingen blev annulleret. Der er ikke trukket noget.');
    besked('Tak for dit køb! Vi venter på bekræftelse fra Stripe …');
    for (let i = 0; i < 15; i++) {
      const k = await synk().catch(() => null);
      if (k && K.erPremium(k)) { visKonto(); return besked(`Tak! ${K.PLANER.premium.navn} er aktiveret.`); }
      await new Promise(r => setTimeout(r, 2000));
    }
    besked('Betalingen er modtaget, men bekræftelsen er ikke kommet endnu. Genindlæs siden om et øjeblik.', true);
  }

  // Operator-kode (kun prototypen). Åbnes med konto.html#operator.
  function visOperatorKort() {
    const kort = $('#operatorKort'); kort.hidden = false;
    $('#opServerHint').hidden = !server; $('#opForm').hidden = server;
    $('#opKnap').onclick = async () => {
      try {
        const ok = await K.aktiverOperator($('#opKode').value);
        if (!ok) { $('#opFejl').textContent = 'Forkert kode.'; return; }
        kort.hidden = true; history.replaceState(null, '', location.pathname);
        visKonto(); besked('Operator er slået til på denne enhed. Alt er låst op.');
      } catch (e) { $('#opFejl').textContent = e.message; }
    };
    $('#opKode').onkeydown = e => { if (e.key === 'Enter') $('#opKnap').click(); };
    $('#opKode').focus();
  }

  async function start() {
    $('#lSend').onclick = sendKode;
    $('#lLogInd').onclick = bekraeftKode;
    $('#lKode').onkeydown = e => { if (e.key === 'Enter') bekraeftKode(); };
    $('#lEmail').onkeydown = e => { if (e.key === 'Enter') sendKode(); };
    $('#lAnnuller').onclick = () => { $('#login').hidden = true; K.hent() ? visKonto() : startOprettelse(); };
    if (server) {
      try {
        loggetInd = !!(await S.bruger());
        if (loggetInd) {
          const data = await S.hent();
          if (data && data.profil && data.profil.gratis_serie) await synk(data);
          else return efterLogin();
        } else {
          const k = K.hent(); // logget ud (eller udløbet login): Premium gælder først igen efter login
          if (k && (k.server || k.operator)) { k.server = false; k.operator = false; k.plan = 'gratis'; k.premiumTil = null; k.kilde = null; K.gem(k); }
        }
      } catch (e) { besked('Kunne ikke kontakte serveren. Viser kontoen, som den sidst var gemt på enheden.', true); }
    }
    visKonto();
    const status = new URLSearchParams(location.search).get('betaling');
    if (status && server) efterBetaling(status);
    if (location.hash === '#operator') visOperatorKort();
    if (location.hash === '#premium' && !$('#konto').hidden) setTimeout(() => $('#premium').scrollIntoView(), 50);
  }
  start();
})();
