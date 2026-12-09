// Mona – siden "Min konto": oprettelse, serier, anbefalinger, stemmer og abonnement.
'use strict';
(function () {
  const $ = s => document.querySelector(s);
  const K = MonaKonto, KAT = MonaKatalog, S = window.MonaServer;
  // Google Play-udgaven skjuler alt om køb (klassen bruges af .kunWeb i konto.css).
  if (KAT && KAT.PLAY) document.documentElement.classList.add('monaPlay');
  const server = !!(S && S.aktiv); // false: prototype uden server (config.js er tom)
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kladde = { praeferencer: [], gratisSerie: null, voksen: false, maksHede: 2, gemPraeferencer: false };
  let loggetInd = false;
  // Sprog: appens sprog styrer knapper og tekster. Serierne står på deres eget sprog, og serier på appens sprog vises først.
  const UI = window.MONA_LANG === 'da' ? 'da' : 'en';
  const serieSprog = s => s.lang || 'da';
  const sprogFoerst = liste => liste.map((s, i) => ({ s, i })).sort((a, b) => (serieSprog(a.s) !== UI) - (serieSprog(b.s) !== UI) || a.i - b.i).map(x => x.s);
  const navn = o => (UI === 'en' && o.navnEn) || T(o.navn);
  const ordNavn = id => { const k = KAT.NOEGLEORD.find(k => k.id === id); return k ? navn(k) : id; };
  const hedeNavn = v => (UI === 'en' && KAT.HEDE_EN && KAT.HEDE_EN[v]) || T(KAT.HEDE[v]);
  // Hede som flammer: 🔥 pr. trin (0 = 🌿 ingen hede). Grupperes efter seriens højeste hede.
  const flammer = v => (v > 0 ? '🔥'.repeat(v) : '🌿');
  const hedeMaerke = s => `<span class="flammer" title="${esc(T('Hede {h}: {t}', { h: KAT.hedeTekst(s.hede), t: hedeNavn(s.hede[1]) }))}" aria-label="${esc(T('Hede {h}', { h: KAT.hedeTekst(s.hede) }))}">${flammer(s.hede[1])}</span>`;
  let hedeValg = 'alle';
  // Alder: fødselsdatoen bruges kun til at regne ud, om man er fyldt 18. Selve datoen gemmes ikke.
  function fyldt18(dato, nu = new Date()) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dato || ''); if (!m) return null;
    const f = new Date(+m[1], +m[2] - 1, +m[3]); if (isNaN(f) || f > nu || +m[1] < nu.getFullYear() - 120) return null;
    return nu >= new Date(+m[1] + 18, +m[2] - 1, +m[3]);
  }
  let voksenOK = null; // sættes af kontosiden: bekræft 18+ fra hylden // filter på hylden: 'alle' eller et hedetrin
  const datoSprog = () => (window.MonaI18n ? MonaI18n.locale() : 'da-DK');
  function besked(tekst, fejl) { const b = $('#kBesked'); if (!b) return; b.textContent = tekst || ''; b.hidden = !tekst; b.classList.toggle('fejl', !!fejl); }

  // ---------- Fælles byggeklodser ----------
  function chips(boks, valgte, onSkift) {
    boks.innerHTML = KAT.GRUPPER.map(g => `<div class="ordGruppe"><h4>${esc(navn(g))}</h4><div class="chips">` +
      KAT.NOEGLEORD.filter(k => k.gruppe === g.id).map(k =>
        `<button type="button" class="chip${valgte.includes(k.id) ? ' valgt' : ''}" data-id="${k.id}" aria-pressed="${valgte.includes(k.id)}">${esc(navn(k))}</button>`).join('') +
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
    const maks = Math.min(KAT.MAKS_HEDE, tilstand.voksen ? 5 : KAT.VOKSEN_FRA - 1);
    if (tilstand.maksHede > maks) tilstand.maksHede = maks;
    boks.innerHTML = `<label>${T('Hvor meget hede må der være?')} <strong class="hTal"></strong>
      <input type="range" min="0" max="${KAT.MAKS_HEDE}" step="1" value="${tilstand.maksHede}"></label>
      <p class="hint hTekst"></p>`;
    const r = boks.querySelector('input'), vis = () => {
      boks.querySelector('.hTal').textContent = T('højst {n}', { n: r.value });
      boks.querySelector('.hTekst').textContent = hedeNavn(r.value) + (!tilstand.voksen ? '. ' + T(KAT.PLAY ? 'Hede 3 kræver, at du er fyldt 18.' : 'Hede 3–5 kræver, at du er fyldt 18.') : '');
    };
    r.oninput = () => { if (+r.value > maks) r.value = maks; tilstand.maksHede = +r.value; vis(); onSkift(); };
    vis();
  }
  function filter(k) { return { maksHede: k.maksHede, voksen: k.voksen }; }

  function serieKort(s, { knap, maerke, praef } = {}) {
    const fælles = (s.noegleord || []).filter(k => (praef || []).includes(k));
    return `<div class="serie" data-id="${s.id}" style="--s:${s.farve}">
      <div class="omslag"><canvas data-omslag="${s.id}" role="img" aria-label="${esc(s.titel)}"></canvas><span>${esc(s.titel)}</span></div>
      <div class="sInfo">
        <div class="sTop"><strong lang="${serieSprog(s)}">${esc(s.titel)}</strong>${hedeMaerke(s)}<span class="sprogMaerke" title="${T(serieSprog(s) === 'en' ? 'På engelsk' : 'På dansk')}">${serieSprog(s).toUpperCase()}</span>${maerke ? `<span class="maerke">${maerke}</span>` : ''}</div>
        <p class="hint" lang="${serieSprog(s)}" data-noi18n>${esc(s.epoke)} · ${esc(s.tone)}</p>
        <p class="hint hedeLinje">${flammer(s.hede[1])} ${esc(hedeNavn(s.hede[1]))}</p>
        <p lang="${serieSprog(s)}" data-noi18n>${esc(s.beskrivelse)}</p>
        <p class="hint">${s.noegleord.map(k => fælles.includes(k) ? `<b>${esc(ordNavn(k))}</b>` : esc(ordNavn(k))).join(', ')}</p>
        ${knap || ''}
      </div></div>`;
  }
  function eksempelNote() { return KAT.UDKAST ? `<p class="hint eksempel">${T('Første bog i hver serie er udgivet. Flere bøger er på vej.')}</p>` : ''; }
  // Knapper til de bøger, der er skrevet. Ejer man serien, får man hele bogen, ellers første kapitel.
  function bogKnapper(s, ejer) {
    const b = s.boeger || [];
    if (!b.length) return `<p class="hint">${T('4–6 bøger · første bog er under skrivning')}</p>`;
    return '<div class="row">' + b.map(x => `<button class="btn${ejer ? ' primary' : ''}" data-laes="${s.id}" data-nr="${x.nr}"${ejer ? '' : ' data-smag="1"'}>${ejer ? T('📖 Læs bog {n}: {t}', { n: x.nr, t: esc(x.titel) }) : T('Læs første kapitel gratis')}</button>`).join('') +
      `</div><p class="hint">${T('{n} af {k} bøger udgivet · med historiske billeder · kan læses højt', { n: b.length, k: s.antalBoeger || '4–6' })}</p><p class="hint laesStatus" data-status="${s.id}"></p>`;
  }
  async function laesBog(knap) {
    const s = KAT.SERIER.find(x => x.id === knap.dataset.laes);
    const st = document.querySelector(`[data-status="${s.id}"]`);
    const vis = t => { if (st) st.textContent = t; else besked(t); };
    knap.disabled = true;
    try {
      const id = await window.MonaSerier.aabn(s, Number(knap.dataset.nr), { smagsproeve: !!knap.dataset.smag, status: vis });
      location.href = 'laeser.html#bog=' + id;
    } catch (e) {
      vis(T('Bogen kunne ikke åbnes: {e}. Kræver internet første gang.', { e: e.message }));
      knap.disabled = false;
    }
  }
  document.addEventListener('click', e => { const k = e.target.closest('[data-laes]'); if (k) laesBog(k); });
  // Knapper i serie-arket: "Angiv alder" og "Mona Plus" lukker arket først.
  document.addEventListener('click', e => {
    const v = e.target.closest('[data-voksen]'), p = e.target.closest('[data-tilplus]');
    if (!v && !p) return;
    const ark = $('#serieArk'); if (ark && ark.open) ark.close ? ark.close() : ark.removeAttribute('open');
    if (v) {
      if (!K.hent()) { location.hash = 'konto'; return; }
      const f = $('#kFoedt'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); }
    }
  });
  function anbefalinger(k) {
    const serier = sprogFoerst(KAT.anbefal(KAT.SERIER, k.praeferencer, [k.gratisSerie], filter(k)).filter(s => s.point > 0)).slice(0, 3);
    const klassikere = KAT.anbefal(KAT.KLASSIKERE, k.praeferencer).filter(b => b.point > 0).slice(0, 4);
    const premium = K.erPremium(k);
    let h = '';
    if (serier.length) {
      h += `<h3>${T('Serier')}</h3><div class="serier">` + serier.map(s => serieKort(s, { praef: k.praeferencer,
        maerke: T(premium ? 'Inkluderet' : 'Første kapitel gratis'),
        knap: premium ? '' : `<a class="btn" href="#premium">${T('Hele serien med Premium')}</a>` })).join('') + '</div>';
    }
    if (klassikere.length) {
      h += `<h3>${T('Klassikere du frit må scanne')}</h3><p class="hint">${T('Ophavsretten er udløbet, så du må scanne dem og lave din egen e-bog og lydbog.')}</p><ul class="klassikere">` +
        klassikere.map(b => `<li><strong>${esc(b.titel)}</strong> ${T('af')} ${esc(b.forfatter)} <span class="hint">· ${b.noegleord.map(ordNavn).join(', ')}</span></li>`).join('') + '</ul>';
    }
    return (h || `<p class="hint">${T('Vælg flere emner for at få anbefalinger.')}</p>`) + eksempelNote();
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
    const liste = sprogFoerst(KAT.anbefal(KAT.SERIER, kladde.praeferencer, [], filter(kladde)));
    if (kladde.gratisSerie && !liste.some(s => s.id === kladde.gratisSerie)) kladde.gratisSerie = null;
    const kort = s => serieKort(s, { praef: kladde.praeferencer,
      maerke: s.point ? T('{n} match', { n: s.point }) : '',
      knap: `<button class="btn vaelg${kladde.gratisSerie === s.id ? ' primary' : ''}" data-serie="${s.id}">${T(kladde.gratisSerie === s.id ? '✓ Valgt' : 'Vælg gratis')}</button>` });
    // Top 3 på appens sprog; resten på samme sprog under "Se alle", og serierne på det andet sprog i deres egen, synlige liste.
    const egne = liste.filter(s => serieSprog(s) === UI), andre = liste.filter(s => serieSprog(s) !== UI);
    const forrest = egne.length ? egne : andre, bagest = egne.length ? andre : [];
    const top = forrest.slice(0, 3), resten = forrest.slice(3);
    const liste2 = (l, titel) => l.length ? `<details class="laaste"${l.some(s => s.id === kladde.gratisSerie) ? ' open' : ''}><summary>${titel}</summary><div class="serier">${l.map(kort).join('')}</div></details>` : '';
    $('#oSerier').innerHTML = top.map(kort).join('') +
      liste2(resten, T('Se alle {n} serier', { n: forrest.length })) +
      liste2(bagest, T(UI === 'en' ? 'Serier på dansk ({n})' : 'Serier på engelsk ({n})', { n: bagest.length })) +
      (liste.length < KAT.SERIER.length ? `<p class="hint">${TN(KAT.SERIER.length - liste.length, '1 serie er skjult på grund af hede-valget.', '{n} serier er skjult på grund af hede-valget.')}</p>` : '') + eksempelNote();
    $('#oOpret').disabled = !kladde.gratisSerie;
  }
  function startOprettelse() {
    $('#opret').hidden = false; $('#kontoVisning').hidden = true;
    const ordKnap = () => { $('#oOrdNaeste').textContent = T(kladde.praeferencer.length ? 'Næste' : 'Spring over'); };
    chips($('#oOrd'), kladde.praeferencer, ordKnap); ordKnap();
    $('#oFoedt').max = new Date().toISOString().slice(0, 10);
    $('#oFoedt').onchange = () => {
      const v = fyldt18($('#oFoedt').value); $('#oFoedt').classList.remove('fejl');
      if (v == null) return;
      kladde.voksen = v; kladde.maksHede = v ? KAT.MAKS_HEDE : Math.min(kladde.maksHede, 2); kladde.alderTjekket = Date.now();
      hedeVaelger($('#oHede'), kladde, () => {});
    };
    $('#oGemPraefBoks').hidden = !server;
    $('#oGemPraef').onchange = () => { kladde.gemPraeferencer = $('#oGemPraef').checked; };
    $('#oEmailLabel').firstChild.textContent = T(server ? 'E-mail (bruges til at logge ind)' : 'E-mail (valgfri)') + ' ';
    $('#oLagerHint').textContent = T(server
      ? 'Vi sender en kode til din e-mail, så du kan logge ind på mobil og pc. Ingen adgangskode.'
      : 'Kontoen gemmes kun på denne enhed, indtil Mona får en server.');
    $('#oLoginLink').hidden = !server || loggetInd;
    $('#oLoginLink').onclick = e => { e.preventDefault(); visLogin({ tilstand: 'login' }); };
    hedeVaelger($('#oHede'), kladde, () => {});
    $('#opret').onclick = e => {
      if (e.target.closest('[data-naeste]')) {
        if (trin === 1 && !$('#oNavn').value.trim()) { $('#oNavn').focus(); $('#oNavn').classList.add('fejl'); return; }
        if (trin === 1 && fyldt18($('#oFoedt').value) == null) { $('#oFoedt').focus(); $('#oFoedt').classList.add('fejl'); return; }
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
    $('#oFaerdig').onclick = () => { visKonto(); visFane('serier'); scrollTo(0, 0); };
    visTrin(1);
  }

  async function fuldfoerOprettelse() {
    const k = K.opret({ navn: $('#oNavn').value, email: $('#oEmail').value, praeferencer: kladde.praeferencer.slice(), gratisSerie: kladde.gratisSerie, voksen: kladde.voksen, maksHede: kladde.maksHede });
    if (kladde.alderTjekket) { k.alderTjekket = kladde.alderTjekket; K.gem(k); }
    if (server && loggetInd) {
      k.gemPraeferencer = kladde.gemPraeferencer; k.samtykkeTid = Date.now(); k.server = true; K.gem(k);
      try { await S.gemProfil(K.tilServerProfil(k)); await synk(); } catch (e) { besked(T('Kontoen er oprettet, men kunne ikke gemmes på serveren:') + ' ' + e.message, true); }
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
    $('#login').hidden = false; $('#opret').hidden = true; $('#kontoVisning').hidden = true;
    $('#lTitel').textContent = T(tilstand === 'opret' ? 'Bekræft din e-mail' : tilstand === 'gem' ? 'Gem din konto' : 'Log ind');
    $('#lTekst').textContent = T(tilstand === 'opret'
      ? 'Vi har sendt en e-mail til dig. Tryk på linket i den for at oprette kontoen.'
      : tilstand === 'gem' ? 'Få en login-kode på e-mail. Så gemmes din konto, din gratis serie og dit abonnement, og du kan logge ind på andre enheder.'
        : 'Skriv din e-mail, så sender vi en 6-cifret kode. Du skal ikke huske nogen adgangskode.');
    $('#lEmail').value = email || $('#lEmail').value || '';
    $('#lKodeBoks').hidden = true; $('#lKode').value = ''; $('#lFejl').textContent = '';
    $('#lEmail').dataset.navn = navn || '';
    if (tilstand === 'opret' && email) sendKode(); else $('#lEmail').focus();
  }
  async function sendKode() {
    const email = $('#lEmail').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { $('#lFejl').textContent = T('Skriv en gyldig e-mail.'); $('#lEmail').focus(); return; }
    $('#lSend').disabled = true; $('#lFejl').textContent = T('Sender kode …');
    try {
      await S.sendKode(email, $('#lEmail').dataset.navn || undefined);
      $('#lKodeBoks').hidden = false; $('#lFejl').textContent = T('Vi har sendt en 6-cifret kode til {e}. Skriv den her for at logge ind. Kommer den ikke, så tjek spam.', { e: email });
      $('#lKode').focus();
    } catch (e) { $('#lFejl').textContent = e.message; }
    finally { $('#lSend').disabled = false; }
  }
  async function bekraeftKode() {
    $('#lLogInd').disabled = true; $('#lFejl').textContent = T('Tjekker koden …');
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
    // Ny bruger, som endnu ikke har valgt serie: fortsæt oprettelsen fra trin 1 (navn er udfyldt),
    // så 18+-fluebenet ikke springes over. Ellers kan hede-skyderen ikke komme over 2.
    $('#oNavn').value = (data && data.profil && data.profil.navn) || $('#oNavn').value;
    $('#oEmail').value = data ? data.email : '';
    startOprettelse();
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
    gemTimer = setTimeout(() => S.gemProfil(K.tilServerProfil(k)).catch(e => besked(T('Kunne ikke gemme på serveren:') + ' ' + e.message, true)), 600);
  }

  // ---------- Kontoen ----------
  function datoTekst(ms) { return new Date(ms).toLocaleDateString(datoSprog(), { day: 'numeric', month: 'long', year: 'numeric' }); }

  function visKonto() {
    const k = K.hent();
    if (!k) return aktuelFane() === 'bibliotek' || INFO.includes(aktuelFane()) ? anvend(aktuelFane()) : startOprettelse();
    $('#opret').hidden = true;
    const premium = K.erPremium(k), plan = K.plan(k);
    $('#kNavn').textContent = k.navn || T('læser');
    $('#kEmail').textContent = k.email || '';
    $('#kAvatar').textContent = ((k.navn || '').trim()[0] || '★').toUpperCase();
    $('#kAvatar').classList.toggle('premium', premium);
    visGratisKnap(k);
    $('#kSlet').textContent = T(server && loggetInd ? 'Slet min konto' : 'Slet konto på denne enhed');
    $('#kSletTekst').textContent = T(server && loggetInd
      ? 'Sletter du kontoen, stopper et løbende abonnement, og dine valg og din gratis serie slettes fra serveren. Dine scannede bøger ligger kun på din enhed og bliver ikke slettet.'
      : 'Sletter du kontoen, forsvinder dine valg og din gratis serie, men ikke dine scannede bøger, som altid kun ligger på din enhed.');
    visLoginStatus(k);
    $('#kPlan').textContent = k.operator ? '★ Operator' : premium ? '★ ' + K.PLANER.premium.navn : T('Gratis');
    $('#kPlan').classList.toggle('premium', premium);
    $('#kStatus').textContent = k.operator ? T('Operator-adgang: alle funktioner, serier og stemmer er låst op til test.') : premium
      ? T(k.kilde === 'aarskort' ? '{p} er betalt til {d}. Ubegrænsede e-bøger.' : k.opsagt ? '{p} er opsagt og slutter {d}. Ubegrænsede e-bøger.' : '{p} fornyes {d}. Ubegrænsede e-bøger.', { p: K.PLANER.premium.navn, d: datoTekst(k.premiumTil) })
      : T('Du har lavet {n} af {k} gratis e-bøger denne måned.', { n: K.bogeBrugt(k), k: plan.bogGraense });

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
      besked(T(kk.gemPraeferencer ? 'Dine emner gemmes nu på din konto.' : 'Dine emner er slettet fra serveren og ligger kun på denne enhed.'));
    };
    hedeVaelger($('#kHede'), hede, () => { gemHede(); visSerier(K.hent()); });
    $('#kVoksen').checked = hede.voksen;
    voksenOK = () => { hede.voksen = true; hede.maksHede = 5; $('#kVoksen').checked = true; hedeVaelger($('#kHede'), hede, () => { gemHede(); visSerier(K.hent()); }); gemHede(); visSerier(K.hent()); };
    $('#kVoksen').onchange = () => { hede.voksen = $('#kVoksen').checked; hedeVaelger($('#kHede'), hede, () => { gemHede(); visSerier(K.hent()); }); gemHede(); visSerier(K.hent()); };

    visStemmer(k);
    visPlaner(k);

    // Synkronisering sker automatisk, når man er logget ind (sync.js).
    const kanSynk = server && loggetInd && (!(window.MonaSync && MonaSync.KUN_PLUS) || premium);
    $('#kSyncHint').textContent = kanSynk
      ? T('✓ Til. Hvor langt du er i hver bog, de serier du har begyndt på, og læserens tekst, farver og sprog følger med på alle enheder, hvor du er logget ind med samme e-mail. Dine egne scannede e-bøger og lydfiler bliver på den enhed, hvor du lagde dem ind.')
      : !server || !loggetInd ? T('Log ind på begge enheder med samme e-mail, så følger din læsning med.')
        : T('Kræver {p}.', { p: K.PLANER.premium.navn });
    $('#kPlusKort').hidden = premium;
    anvend(aktuelFane());
  }

  // Genvej øverst: læs første bog i den gratis serie.
  function visGratisKnap(k) {
    const knap = $('#kLaesGratis'); if (!knap) return;
    const s = KAT.SERIER.find(x => x.id === k.gratisSerie), b = s && (s.boeger || [])[0];
    knap.hidden = !b; if (!b) return;
    knap.textContent = T('📖 Læs {t}', { t: s.titel });
    knap.dataset.laes = s.id; knap.dataset.nr = b.nr;
  }

  // ---------- Visninger ----------
  // Bibliotek (forsiden, kan ses uden konto) og Konto med underpunkter. Hash-adresserne er de samme som før,
  // så fx Polars konto.html?betaling=ok#premium og gamle links (#serier, #stemmer) stadig virker.
  const FANER = ['bibliotek', 'konto', 'kontakt', 'om', 'ansvar', 'emner', 'stemme', 'premium', 'indstillinger'];
  const INFO = ['kontakt', 'om', 'ansvar']; // kan ses uden konto
  const GAMLE = { stemmer: 'stemme', boeger: 'bibliotek', serier: 'bibliotek', '': 'bibliotek', operator: 'konto' };
  function faneFraHash() { const h = location.hash.slice(1); return FANER.includes(h) ? h : (h in GAMLE ? GAMLE[h] : null); }
  function aktuelFane() { return faneFraHash() || 'bibliotek'; }
  function anvend(navn) {
    const k = K.hent(), bib = navn === 'bibliotek';
    $('#bibVisning').hidden = !bib;
    if (bib) {
      $('#kontoVisning').hidden = true; $('#opret').hidden = true; $('#login').hidden = true; $('#infoLinks').hidden = true;
      visSerier(k || GAEST); visFortsaet(k);
      return;
    }
    $('#infoLinks').hidden = true;
    if (INFO.includes(navn)) { // Kontakt, Om os og Ansvarsfraskrivelse: også uden konto
      $('#opret').hidden = true; $('#login').hidden = true; $('#kontoVisning').hidden = false; $('#kMenuSide').hidden = true;
      document.querySelectorAll('.fane[data-fane]').forEach(f => { f.hidden = f.dataset.fane !== navn; });
      return;
    }
    if (!k) { $('#kontoVisning').hidden = true; $('#infoLinks').hidden = false; if ($('#opret').hidden && $('#login').hidden) startOprettelse(); return; }
    if (!$('#login').hidden) return; // midt i et login: bliv der
    $('#opret').hidden = true; $('#kontoVisning').hidden = false;
    $('#kMenuSide').hidden = navn !== 'konto';
    document.querySelectorAll('.fane[data-fane]').forEach(f => { f.hidden = f.dataset.fane !== navn; });
  }
  function visFane(navn) {
    if (!FANER.includes(navn)) navn = GAMLE[navn] || 'bibliotek';
    if (location.hash.slice(1) !== navn) history.replaceState(null, '', location.pathname + location.search + '#' + navn);
    window.dispatchEvent(new HashChangeEvent('hashchange')); // nav.js markerer fanen
  }
  function startFaner() {
    window.addEventListener('hashchange', () => { anvend(aktuelFane()); scrollTo(0, 0); });
    document.querySelectorAll('#kSprog [data-sprog]').forEach(b => {
      const valgt = b.dataset.sprog === UI; b.classList.toggle('primary', valgt); b.setAttribute('aria-pressed', valgt);
      b.onclick = () => { if (!valgt && window.MonaI18n) MonaI18n.setLang(b.dataset.sprog); };
    });
  }

  // Gæst (ingen konto endnu): kan se hele hylden og læse første kapitel gratis.
  const GAEST = { gaest: true, praeferencer: [], gratisSerie: null, voksen: false, maksHede: 2 };

  // "Fortsæt med at læse": den bog på enheden, man sidst havde åben. Ellers første bog i ens gratis serie.
  async function visFortsaet(k) {
    const boks = $('#fortsaet');
    $('#gaest').hidden = !!k;
    let bog = null, pos = {};
    try {
      const L = window.MonaLib, alle = L ? await L.all() : [];
      const med = await Promise.all(alle.map(async b => ({ b, p: await L.getPos(b.id) })));
      med.sort((x, y) => (y.p.sidst || 0) - (x.p.sidst || 0) || (y.b.added || 0) - (x.b.added || 0));
      if (med.length) ({ b: bog, p: pos } = med[0]);
    } catch (e) { /* intet bibliotek på enheden */ }
    // En bog læst på en anden enhed (kun på kontoen), som er nyere end den seneste her.
    const fjern = window.MonaSync ? MonaSync.fjerne().slice().sort((a, b) => Date.parse(b.opdateret) - Date.parse(a.opdateret))[0] : null;
    if (fjern && (!bog || Date.parse(fjern.opdateret) > (pos.sidst || 0))) {
      const s = KAT.SERIER.find(x => x.id === fjern.serie), info = s && (s.boeger || []).find(b => b.nr === fjern.nr);
      if (info) {
        const pct = fjern.pos && fjern.pos.pct != null ? Math.max(0, Math.min(100, fjern.pos.pct)) : null;
        boks.hidden = false;
        boks.innerHTML = `<div class="fOmslag omslag" style="--s:${s.farve}"><canvas data-omslag="${s.id}" role="img" aria-label="${esc(s.titel)}"></canvas><span>${esc(s.titel)}</span></div>
          <div class="fInfo"><p class="fOver">${T('Fortsæt med at læse')}</p>
          <strong data-noi18n>${esc(window.MonaSerier.bogTitel(s, fjern.nr, { meta: { titel: info.titel } }, fjern.smagsproeve))}</strong>
          <span class="hint">${T('☁️ Fra din anden enhed')}</span>
          ${pct != null ? `<div class="fBar"><i style="width:${pct}%"></i></div><span class="hint">${T('{p} % af bogen', { p: pct })}</span>` : ''}
          <div class="row"><button class="btn primary" id="fFjernLaes">${T('📖 Læs')}</button></div><p class="hint" id="fFjernStatus"></p></div>`;
        $('#fFjernLaes').onclick = async e => {
          e.target.disabled = true;
          try { const id = await MonaSync.aabn(fjern, t => { $('#fFjernStatus').textContent = t; }); location.href = 'laeser.html#bog=' + id; }
          catch (err) { $('#fFjernStatus').textContent = T('Bogen kunne ikke åbnes: {e}. Kræver internet første gang.', { e: err.message }); e.target.disabled = false; }
        };
        return;
      }
    }
    const gratis = k && KAT.SERIER.find(x => x.id === k.gratisSerie), gb = gratis && (gratis.boeger || [])[0];
    if (!bog && !gb) { boks.hidden = true; return; }
    boks.hidden = false;
    if (bog) {
      const pct = pos.pct != null ? Math.max(0, Math.min(100, pos.pct)) : null;
      const lyd = bog.audio && bog.audio.length;
      boks.innerHTML = `<div class="fOmslag"><img alt=""><span class="ph">📖</span></div>
        <div class="fInfo"><p class="fOver">${T(pos.sidst ? 'Fortsæt med at læse' : 'Din seneste bog')}</p>
        <strong data-noi18n>${esc(bog.title || T('Uden titel'))}</strong>
        <span class="hint" data-noi18n>${esc(bog.author || '')}</span>
        ${pct != null ? `<div class="fBar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div><span class="hint">${T('{p} % af bogen', { p: pct })}</span>` : ''}
        <div class="row">${bog.epub ? `<a class="btn primary" href="laeser.html#bog=${encodeURIComponent(bog.id)}">${T('📖 Læs')}</a>` : ''}${lyd ? `<a class="btn" href="laeser.html#bog=${encodeURIComponent(bog.id)}&lyt=1">${T('🎧 Lyt')}</a>` : ''}</div></div>`;
      const img = boks.querySelector('img');
      if (bog.cover) { img.src = URL.createObjectURL(bog.cover); boks.querySelector('.ph').hidden = true; } else img.hidden = true;
    } else {
      boks.innerHTML = `<div class="fOmslag omslag" style="--s:${gratis.farve}"><canvas data-omslag="${gratis.id}" role="img" aria-label="${esc(gratis.titel)}"></canvas><span>${esc(gratis.titel)}</span></div>
        <div class="fInfo"><p class="fOver">${T('Din gratis serie')}</p><strong lang="${serieSprog(gratis)}">${esc(gratis.titel)}</strong>
        <span class="hint" data-noi18n>${esc(gratis.epoke)}</span>
        <div class="row"><button class="btn primary" data-laes="${gratis.id}" data-nr="${gb.nr}">${T('📖 Begynd at læse')}</button></div>
        <p class="hint laesStatus" data-status="${gratis.id}"></p></div>`;
    }
  }

  addEventListener('mona-sync', () => { if (!$('#bibVisning').hidden) visFortsaet(K.hent()); });

  // Arket med en series detaljer (åbnes ved tryk på et omslag).
  let arkKort = {};
  function aabnArk(id) {
    const html = arkKort[id]; if (!html) return;
    const ark = $('#serieArk');
    $('#serieArkIndhold').innerHTML = html;
    if (ark.showModal) { if (!ark.open) ark.showModal(); } else ark.setAttribute('open', '');
  }
  function lukArk() { const ark = $('#serieArk'); if (ark.close) ark.close(); else ark.removeAttribute('open'); }
  (function () {
    const ark = $('#serieArk'); if (!ark) return;
    ark.addEventListener('click', e => { if (e.target === ark || e.target.closest('.arkLuk')) lukArk(); });
  })();

  // Kort for en serie med hede 3+, før man har bekræftet 18+: kun titel, epoke og flammer, sløret omslag, ingen beskrivelse.
  function alderKort(s) {
    return `<div class="serie alder" data-id="${s.id}" style="--s:${s.farve}">
      <div class="omslag"><canvas data-omslag="${s.id}" role="img" aria-label="${esc(s.titel)}"></canvas><span>${esc(s.titel)}</span><b class="laas" aria-hidden="true">🔞</b></div>
      <div class="sInfo">
        <div class="sTop"><strong lang="${serieSprog(s)}">${esc(s.titel)}</strong>${hedeMaerke(s)}<span class="sprogMaerke">${serieSprog(s).toUpperCase()}</span><span class="maerke">18+</span></div>
        <p class="hint" lang="${serieSprog(s)}" data-noi18n>${esc(s.epoke)}</p>
        <p class="hint hedeLinje">${flammer(s.hede[1])} ${esc(hedeNavn(s.hede[1]))}</p>
        <p>${T('Kun for voksne. Angiv din fødselsdato øverst for at se beskrivelsen og læse.')}</p>
        <button class="btn" data-voksen="1">${T('Angiv alder')}</button>
      </div></div>`;
  }
  function visSerier(k) {
    // Hylden viser ALLE serier: dine egne først, derefter alle de andre sorteret efter hede (🌿 → 🔥🔥🔥🔥🔥).
    // Hede 3+ vises sløret med 18+-knap, indtil man har bekræftet sin alder.
    const alle = sprogFoerst(KAT.anbefal(KAT.SERIER, k.praeferencer, [], null));
    const egne = KAT.SERIER.filter(s => s.id === k.gratisSerie).concat(alle.filter(s => s.id !== k.gratisSerie && K.harSerie(k, s.id)));
    // Har man ikke angivet alder (ældre konti), spørges der én gang øverst. Under 18: hede 3+ vises ikke.
    const spoergAlder = !k.voksen && !k.alderTjekket;
    const under18 = !k.voksen && !!k.alderTjekket;
    const andre = alle.filter(s => !egne.includes(s) && !(under18 && s.hede && s.hede[0] >= KAT.VOKSEN_FRA));
    const aldersLaast = s => spoergAlder && s.hede && s.hede[0] >= KAT.VOKSEN_FRA;
    const detaljer = s => aldersLaast(s) ? alderKort(s) : K.harSerie(k, s.id)
      ? serieKort(s, { praef: k.praeferencer, maerke: s.id === k.gratisSerie ? T('Din gratis serie') : 'Premium', knap: bogKnapper(s, true) })
      : serieKort(s, { praef: k.praeferencer, maerke: '🔒 Premium', knap: ((s.boeger || []).length ? bogKnapper(s, false) : '') +
          (K.erPremium(k) ? '' : `<a class="btn" href="#premium" data-tilplus>${T('★ Hele serien med Mona Plus')}</a>`) });
    arkKort = {};
    // Hylden: store omslag. Tryk på et omslag åbner arket med beskrivelse og knapper.
    const kort = s => {
      arkKort[s.id] = detaljer(s);
      const laast = aldersLaast(s), ejer = K.harSerie(k, s.id);
      const maerke = laast ? '18+' : s.id === k.gratisSerie ? T('Gratis') : ejer ? '' : '🔒';
      return `<button type="button" class="flise${laast ? ' alder' : ''}" data-vis="${s.id}" style="--s:${s.farve}">
        <span class="omslag"><canvas data-omslag="${s.id}" role="img" aria-label="${esc(s.titel)}"></canvas><span>${esc(s.titel)}</span></span>
        ${maerke ? `<span class="fMaerke${s.id === k.gratisSerie ? ' gratis' : ''}">${maerke}</span>` : ''}
        <span class="fTitel" lang="${serieSprog(s)}">${esc(s.titel)}</span></button>`;
    };
    const trin = [...new Set(andre.map(s => s.hede[1]))].sort((a, b) => a - b);
    if (hedeValg !== 'alle' && !trin.includes(+hedeValg)) hedeValg = 'alle';
    const grupper = trin.map(h => {
      const l = andre.filter(s => s.hede[1] === h);
      return `<section class="hedeGruppe" data-hede="${h}"${hedeValg !== 'alle' && +hedeValg !== h ? ' hidden' : ''}>
        <h4><span class="flammer">${flammer(h)}</span> ${esc(hedeNavn(h))} <span class="hint">(${l.length})</span></h4>
        <div class="fliser">${l.map(kort).join('')}</div></section>`;
    }).join('');
    $('#kSerier').innerHTML = (spoergAlder && !k.gaest ? `<div class="alderBoks"><strong>${T('Hvornår er du født?')}</strong>
        <p class="hint">${T('Så kan vi vise alle serierne, også dem for voksne (hede 3 og op), hvis du er fyldt 18. Vi gemmer kun, om du er fyldt 18, ikke datoen.')}</p>
        <div class="row"><input type="date" id="kFoedt" max="${new Date().toISOString().slice(0, 10)}" aria-label="${esc(T('Fødselsdato'))}"><button class="btn primary" id="kFoedtOK">${T('Gem')}</button></div></div>` : '') +
      (egne.length ? `<section class="hedeGruppe"><h4>${T('Dine serier')}</h4><div class="fliser">${egne.map(kort).join('')}</div></section>` : '') +
      (andre.length ? `<p class="hint hyldeHint">${T('Første kapitel er gratis. Hele serien med Premium.')}</p>
        <div class="hedeFilter" role="group" aria-label="${esc(T('Vælg hede'))}">` +
        [['alle', T('Vis alle')]].concat(trin.map(h => [String(h), flammer(h)])).map(([v, t]) =>
          `<button class="chip${String(hedeValg) === v ? ' valgt' : ''}" data-hedevalg="${v}" aria-pressed="${String(hedeValg) === v}"${v === 'alle' ? '' : ` title="${esc(hedeNavn(+v))}"`}>${t}</button>`).join('') +
        '</div>' + grupper : '') + eksempelNote();
    $('#kSerier').querySelectorAll('[data-hedevalg]').forEach(b => { b.onclick = () => { hedeValg = b.dataset.hedevalg; visSerier(K.hent()); }; });
    $('#kSerier').querySelectorAll('[data-vis]').forEach(b => { b.onclick = () => aabnArk(b.dataset.vis); });
    const ok = $('#kFoedtOK');
    if (ok) ok.onclick = () => {
      const v = fyldt18($('#kFoedt').value);
      if (v == null) { $('#kFoedt').classList.add('fejl'); $('#kFoedt').focus(); return; }
      { const kk = K.hent(); kk.alderTjekket = Date.now(); K.gem(kk); }
      if (v && voksenOK) return voksenOK();
      const kk = K.hent(); kk.voksen = v; kk.maksHede = v ? 5 : Math.min(kk.maksHede == null ? 2 : kk.maksHede, 2);
      K.gem(kk); gemPaaServer(kk); visSerier(kk);
    };

    $('#kAnbefalet').innerHTML = anbefalinger(k);

  }

  function visStemmer(k) {
    const premium = K.erPremium(k);
    $('#kStemmer').innerHTML = K.STEMMER.map(s => {
      const laast = s.premium && !premium, valgt = k.stemme === s.id;
      return `<div class="stemme${valgt ? ' valgt' : ''}${laast ? ' laast' : ''}">
        <div><strong>${esc(T(s.navn))}</strong> <span class="hint">· ${esc(T(s.udbyder))}</span>${s.premium ? ' <span class="maerke">Premium</span>' : ''}<br><span class="hint">${esc(T(s.note))}</span></div>
        <div class="row"><button class="btn" data-proev="${s.id}">${T('▶ Prøv')}</button>
        ${laast ? `<button class="btn" data-laas="${s.id}">${T('🔒 Lås op')}</button>` : `<button class="btn${valgt ? ' primary' : ''}" data-stemme="${s.id}">${T(valgt ? '✓ Valgt' : 'Vælg')}</button>`}</div>
      </div>`;
    }).join('');
    $('#kStemmeHint').textContent = '';
    $('#kStemmer').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.stemme) { const kk = K.hent(); kk.stemme = b.dataset.stemme; K.gem(kk); visStemmer(kk); gemPaaServer(kk); }
      else if (b.dataset.laas) K.visOpgrader(T('Premium-stemmerne lyder som en rigtig oplæser og gør lydbøgerne meget behageligere at lytte til.'));
      else if (b.dataset.proev) proev(b.dataset.proev);
    };
  }

  const PROEVETEKST = UI === 'en' ? 'It was a cold winter in York, and the ice lay thick on the river.' : 'Det var en kold vinter i Ribe, og isen lå tyk på åen.';
  let proeveLyd = null;
  function proev(id) {
    const s = K.STEMMER.find(s => s.id === id);
    if (s.proeve) {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      const a = proeveLyd || (proeveLyd = new Audio());
      if (!a.paused && a.dataset.id === id) { a.pause(); $('#kStemmeHint').textContent = ''; return; }
      a.pause(); a.src = s.proeve; a.dataset.id = id;
      $('#kStemmeHint').textContent = T('Afspiller lydprøve af {n}. Tryk Prøv igen for at stoppe.', { n: s.navn });
      a.play().catch(() => { $('#kStemmeHint').textContent = T('Lydprøven kunne ikke afspilles. Tjek din internetforbindelse.'); });
      return;
    }
    if (proeveLyd) proeveLyd.pause();
    if (!('speechSynthesis' in window)) { $('#kStemmeHint').textContent = T('Denne browser kan ikke læse op.'); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(PROEVETEKST); u.lang = UI === 'en' ? 'en-GB' : 'da-DK';
    const re = UI === 'en' ? /^en/i : /^da/i;
    const dansk = speechSynthesis.getVoices().find(v => re.test(v.lang));
    if (dansk) u.voice = dansk;
    $('#kStemmeHint').textContent = dansk ? T('Afspiller med {n}.', { n: dansk.name }) : T('Der er ingen dansk stemme på enheden, så en anden stemme bruges. Installér dansk tale i telefonens eller Windows\' indstillinger.');
    speechSynthesis.speak(u);
  }

  function visLoginStatus(k) {
    const boks = $('#kLogin'), advar = $('#kLoginAdvar');
    advar.innerHTML = '';
    if (!server) { boks.innerHTML = `<p class="hint">${T('Kontoen gemmes kun på denne enhed, indtil Mona får en server.')}</p>`; return; }
    if (loggetInd) {
      boks.innerHTML = `<p>${T('Logget ind som')} <strong data-noi18n>${esc(k.email || '')}</strong></p>
        <p class="hint">${T('Din konto, din gratis serie og dit abonnement følger med, når du logger ind på en anden enhed med samme e-mail.')}</p>
        <button class="btn" id="kLogUd">${T('Log ud')}</button>`;
      $('#kLogUd').onclick = async () => {
        await S.logUd().catch(() => {}); loggetInd = false;
        const kk = K.hent(); if (kk) { kk.server = false; kk.operator = false; kk.plan = 'gratis'; kk.premiumTil = null; kk.kilde = null; K.gem(kk); }
        visKonto(); visFane('serier'); besked(T('Du er logget ud.'));
      };
    } else {
      const knap = id => `<button class="btn primary" id="${id}">${T('Log ind eller gem kontoen')}</button>`;
      boks.innerHTML = `<p class="hint">${T('Kontoen er kun gemt på denne enhed.')}</p>` + knap('kGem');
      advar.innerHTML = `<p class="kAdvar"><span>${T('Kontoen er kun gemt på denne enhed.')}</span> ${knap('kGem2')}</p>`;
      const gem = () => visLogin({ tilstand: 'gem', email: k.email, navn: k.navn });
      $('#kGem').onclick = gem; $('#kGem2').onclick = gem;
    }
  }

  // Testkode fra et link (konto.html?kode=MONATEST#premium) huskes i fanen, også hen over login.
  function testkode() { try { return sessionStorage.getItem('monaTestkode') || ''; } catch (e) { return ''; } }
  function gemTestkode(k) { try { if (k) sessionStorage.setItem('monaTestkode', k); else sessionStorage.removeItem('monaTestkode'); } catch (e) {} }
  (function () {
    const p = new URLSearchParams(location.search);
    const k = (p.get('kode') || '').trim();
    if (/^[A-Za-z0-9-]{3,32}$/.test(k)) gemTestkode(k.toUpperCase());
    if (p.get('betaling') === 'ok') gemTestkode('');
  })();

  function datoKort(ms) { return new Date(ms).toLocaleDateString(datoSprog(), { day: 'numeric', month: 'short', year: 'numeric' }); }
  function visPlaner(k) {
    const premium = K.erPremium(k), P = K.PLANER.premium, G = K.PLANER.gratis;
    let knapper = '';
    if (KAT.PLAY) {
      // Google Play-udgaven: ingen køb, links eller henvisninger til køb uden for Play. Kun status.
      knapper = premium && k.premiumTil ? `<p class="hint">${T('Aktiv til {d}.', { d: datoKort(k.premiumTil) })}</p>` : '';
    } else if (server && !loggetInd) {
      knapper = `<p class="hint">${T('Log ind for at købe, så dit abonnement følger dig på alle enheder.')}</p><button class="btn primary" id="kLogIndKoeb">${T('Log ind')}</button>`;
    } else if (k.operator) {
      knapper = `<p class="hint">${T('Operator: alt er låst op, og der skal ikke betales.')}</p>` +
        (server ? '' : `<button class="btn" id="kOperatorFra">${T('Slå operator fra')}</button>`);
    } else if (premium && k.kilde === 'abonnement') {
      knapper = `<p class="hint">${T(k.opsagt ? 'Opsagt. Stopper {d}.' : 'Fornyes automatisk {d}.', { d: datoKort(k.premiumTil) })}</p>` +
        `<button class="btn" id="kAdministrer">${T(server ? 'Administrer abonnement' : k.opsagt ? 'Genoptag' : 'Opsig')}</button>`;
    } else {
      const forlaeng = premium && k.kilde === 'aarskort';
      knapper = (forlaeng ? `<p class="hint">${T('Betalt til {d}. Fornyes ikke automatisk.', { d: datoKort(k.premiumTil) })}</p>` : '') +
        `<label class="check kSamtykke"><input type="checkbox" id="kSamtykke"><span>${T('Jeg accepterer <a href="handelsbetingelser.html" target="_blank">handelsbetingelserne</a> og at {p} starter med det samme, så fortrydelsesretten bortfalder.', { p: esc(P.navn) })}</span></label>` +
        (forlaeng ? '' : `<button class="btn primary" data-koeb="maaned">${T('{p} kr. om måneden', { p: P.pris })}</button><p class="hint kMetode">${T('Kort, Apple Pay eller Google Pay. Kan opsiges når som helst.')}</p>`) +
        `<button class="btn${forlaeng ? ' primary' : ''}" data-koeb="aar">${T(forlaeng ? 'Forlæng et år: {p} kr.' : '{p} kr. for et år', { p: P.prisAar })}</button><p class="hint kMetode">${T('Betales én gang og fornyes ikke.')}</p>` +
        (k.harBetaling && server ? `<p class="hint"><a href="#" id="kKvitteringer">${T('Se kvitteringer')}</a></p>` : '') +
        (server ? `<details class="kTestkode"${testkode() ? ' open' : ''}><summary>${T('Har du en testkode?')}</summary>` +
          `<label>${T('Testkode')}<input id="kKode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="32" value="${esc(testkode())}"></label>` +
          `<button class="btn primary" id="kBrugKode">${T('Brug koden')}</button>` +
          `<p class="hint">${T('Koden giver et års {p}. Dækker den hele prisen, skal der ikke bruges kort.', { p: esc(P.navn) })}</p></details>` : '');
    }
    $('#kPlaner').innerHTML = `
      <div class="plan${premium ? '' : ' aktiv'}"><h3>${T(G.navn)}${premium ? '' : ` <span class="maerke">${T('Din plan')}</span>`}</h3>
        <p class="pris"><strong>${T('0 kr.')}</strong></p><ul>${G.fordele.map(f => `<li>${esc(T(f))}</li>`).join('')}</ul></div>
      <div class="plan pp${premium ? ' aktiv' : ''}"><h3>${esc(P.navn)}${premium ? ` <span class="maerke">${T('Din plan')}</span>` : ''}</h3>
        <p class="pris">${T('<strong>{p} kr.</strong> / måned <span class="hint">eller {a} kr. / år</span>', { p: P.pris, a: P.prisAar })}</p>
        <ul>${P.fordele.map(f => `<li>${esc(T(f))}</li>`).join('')}</ul>${knapper}</div>`;
    $('#kDemoHint').textContent = KAT.PLAY ? '' : T(MonaBetaling.TILSTAND === 'demo' ? 'Prototype: betalingen er en test, og der trækkes ingen penge.' : 'Betaling sker sikkert hos Polar. Mona ser aldrig dine kortoplysninger. Sælger: The Social Blanket, CVR 46900006.');

    const of = $('#kOperatorFra'); if (of) of.onclick = () => { K.slaaOperatorFra(); visKonto(); besked(T('Operator er slået fra på denne enhed.')); };
    const li = $('#kLogIndKoeb'); if (li) li.onclick = () => visLogin({ tilstand: 'gem', email: k.email, navn: k.navn });
    const koebKnapper = [...$('#kPlaner').querySelectorAll('[data-koeb]')];
    const bk = $('#kBrugKode');
    if (bk) { bk.dataset.koeb = 'aar'; bk.dataset.medKode = '1'; koebKnapper.push(bk); }
    koebKnapper.forEach(b => b.onclick = async () => {
      if (!$('#kSamtykke').checked) { besked(T('Sæt flueben ved handelsbetingelserne først.'), true); $('#kSamtykke').focus(); return; }
      const kode = ($('#kKode') && $('#kKode').value.trim()) || '';
      if (b.dataset.medKode && !kode) { besked(T('Skriv koden først.'), true); $('#kKode').focus(); return; }
      if (kode) gemTestkode(kode);
      b.disabled = true; besked(server ? T('Åbner betalingssiden …') : '');
      try {
        const r = await MonaBetaling.koeb(P, b.dataset.koeb, true, kode);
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
        else { if (!confirm(T('Opsig? Du beholder {p} til perioden udløber.', { p: P.navn }))) return; K.opsig(kk); }
        K.gem(kk); return visKonto();
      }
      besked(T('Åbner kundeportalen …'));
      try { await MonaBetaling.administrer(); } catch (err) { besked(err.message, true); }
    };
    if (adm) adm.onclick = portal;
    if (kv) kv.onclick = portal;
  }

  $('#kSlet') && ($('#kSlet').onclick = async () => {
    if (server && loggetInd) {
      if (!confirm(T('Slet din konto permanent? Et løbende abonnement stoppes, og din gratis serie og dine valg slettes. Det kan ikke fortrydes.'))) return;
      try { await S.sletKonto(); loggetInd = false; } catch (e) { besked(T('Kontoen kunne ikke slettes:') + ' ' + e.message, true); return; }
    } else if (!confirm(T('Slet kontoen på denne enhed?'))) return;
    K.slet(); Object.assign(kladde, { praeferencer: [], gratisSerie: null, voksen: false, maksHede: 2 }); $('#oFoedt').value = ''; startOprettelse();
  });

  // Efter betaling: vent på at serveren har fået Polars besked (webhook), som regel få sekunder.
  async function efterBetaling(status) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (status === 'annulleret') return besked(T('Betalingen blev annulleret. Der er ikke trukket noget.'));
    besked(T('Tak for dit køb! Vi venter på bekræftelse fra Polar …'));
    for (let i = 0; i < 15; i++) {
      const k = await synk().catch(() => null);
      if (k && K.erPremium(k)) { visKonto(); return besked(T('Tak! {p} er aktiveret.', { p: K.PLANER.premium.navn })); }
      await new Promise(r => setTimeout(r, 2000));
    }
    besked(T('Betalingen er modtaget, men bekræftelsen er ikke kommet endnu. Genindlæs siden om et øjeblik.'), true);
  }

  // Operator-kode (kun prototypen). Åbnes med konto.html#operator.
  function visOperatorKort() {
    const kort = $('#operatorKort'); kort.hidden = false;
    $('#opServerHint').hidden = !server; $('#opForm').hidden = server;
    $('#opKnap').onclick = async () => {
      try {
        const ok = await K.aktiverOperator($('#opKode').value);
        if (!ok) { $('#opFejl').textContent = T('Forkert kode.'); return; }
        kort.hidden = true; history.replaceState(null, '', location.pathname);
        visKonto(); besked(T('Operator er slået til på denne enhed. Alt er låst op.'));
      } catch (e) { $('#opFejl').textContent = e.message; }
    };
    $('#opKode').onkeydown = e => { if (e.key === 'Enter') $('#opKnap').click(); };
    $('#opKode').focus();
  }

  async function start() {
    const operatorLink = location.hash === '#operator';
    startFaner();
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
      } catch (e) { besked(T('Kunne ikke kontakte serveren. Viser kontoen, som den sidst var gemt på enheden.'), true); }
    }
    visKonto();
    visFane(location.hash.slice(1) ? aktuelFane() : (new URLSearchParams(location.search).get('betaling') ? 'premium' : 'bibliotek'));
    const status = new URLSearchParams(location.search).get('betaling');
    if (status && server) efterBetaling(status);
    if (operatorLink) visOperatorKort();
  }
  start();
})();
