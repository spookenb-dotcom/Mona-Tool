// Mona Tool – siden "Min konto": oprettelse, serier, anbefalinger, stemmer og abonnement.
'use strict';
(function () {
  const $ = s => document.querySelector(s);
  const K = MonaKonto, KAT = MonaKatalog;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kladde = { praeferencer: [], gratisSerie: null, voksen: false, maksHede: 2 };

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
    hedeVaelger($('#oHede'), kladde, () => {});
    $('#opret').onclick = e => {
      if (e.target.closest('[data-naeste]')) {
        if (trin === 1 && !$('#oNavn').value.trim()) { $('#oNavn').focus(); $('#oNavn').classList.add('fejl'); return; }
        visTrin(trin + 1);
      } else if (e.target.closest('[data-tilbage]')) visTrin(trin - 1);
      const v = e.target.closest('[data-serie]');
      if (v) { kladde.gratisSerie = v.dataset.serie; visSerieValg(); }
    };
    $('#oNavn').oninput = () => $('#oNavn').classList.remove('fejl');
    $('#oOpret').onclick = () => {
      const k = K.opret({ navn: $('#oNavn').value, email: $('#oEmail').value, praeferencer: kladde.praeferencer.slice(), gratisSerie: kladde.gratisSerie, voksen: kladde.voksen, maksHede: kladde.maksHede });
      $('#oVelkommen').textContent = k.navn;
      $('#oAnbefalet').innerHTML = anbefalinger(k);
      visTrin(4);
    };
    $('#oFaerdig').onclick = visKonto;
    visTrin(1);
  }

  // ---------- Kontoen ----------
  function datoTekst(ms) { return new Date(ms).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' }); }

  function visKonto() {
    const k = K.hent(); if (!k) return startOprettelse();
    $('#opret').hidden = true; $('#konto').hidden = false;
    const premium = K.erPremium(k), plan = K.plan(k);
    $('#kNavn').textContent = k.navn || 'læser';
    $('#kEmail').textContent = k.email || '';
    $('#kPlan').textContent = premium ? '★ Premium' : 'Gratis';
    $('#kPlan').classList.toggle('premium', premium);
    $('#kStatus').textContent = premium
      ? `Premium ${k.opsagt ? 'er opsagt og slutter' : 'fornyes'} ${datoTekst(k.premiumTil)}. Ubegrænsede e-bøger.`
      : `Du har lavet ${K.bogeBrugt(k)} af ${plan.bogGraense} gratis e-bøger denne måned.`;

    visSerier(k);

    const praef = k.praeferencer.slice();
    chips($('#kOrd'), praef, v => { const kk = K.hent(); kk.praeferencer = v.slice(); K.gem(kk); visSerier(kk); });
    const hede = { voksen: !!k.voksen, maksHede: k.maksHede == null ? 2 : k.maksHede };
    const gemHede = () => { const kk = K.hent(); kk.voksen = hede.voksen; kk.maksHede = hede.maksHede; K.gem(kk); };
    hedeVaelger($('#kHede'), hede, () => { gemHede(); visSerier(K.hent()); });
    $('#kVoksen').checked = hede.voksen;
    $('#kVoksen').onchange = () => { hede.voksen = $('#kVoksen').checked; hedeVaelger($('#kHede'), hede, () => { gemHede(); visSerier(K.hent()); }); gemHede(); visSerier(K.hent()); };

    visStemmer(k);
    visPlaner(k);

    $('#kSync').checked = premium && !!k.sync; $('#kSync').disabled = !premium;
    $('#kSyncHint').textContent = premium
      ? 'Prototype: der er endnu ingen server at synkronisere med. Valget huskes til den er klar.'
      : 'Kræver Premium.';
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
      if (b.dataset.stemme) { const kk = K.hent(); kk.stemme = b.dataset.stemme; K.gem(kk); visStemmer(kk); }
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

  function visPlaner(k) {
    const premium = K.erPremium(k);
    $('#kPlaner').innerHTML = ['gratis', 'premium'].map(id => {
      const p = K.PLANER[id], aktiv = (id === 'premium') === premium;
      let knap = '';
      if (id === 'premium' && !premium) knap = `<button class="btn primary" id="kKoeb">Prøv Premium</button>`;
      if (id === 'premium' && premium) knap = k.opsagt ? `<button class="btn" id="kGenoptag">Genoptag</button>` : `<button class="btn" id="kOpsig">Opsig</button>`;
      return `<div class="plan${aktiv ? ' aktiv' : ''}${id === 'premium' ? ' pp' : ''}">
        <h3>${p.navn}${aktiv ? ' <span class="maerke">Din plan</span>' : ''}</h3>
        <p class="pris">${p.pris ? `<strong>${p.pris} kr.</strong> / ${p.interval}` : '<strong>0 kr.</strong>'}</p>
        <ul>${p.fordele.map(f => `<li>${esc(f)}</li>`).join('')}</ul>${knap}</div>`;
    }).join('');
    $('#kDemoHint').textContent = MonaBetaling.TILSTAND === 'demo' ? 'Prototype: betalingen er en test, og der trækkes ingen penge.' : '';
    const koeb = $('#kKoeb'), opsig = $('#kOpsig'), genoptag = $('#kGenoptag');
    if (koeb) koeb.onclick = async () => {
      try {
        const r = await MonaBetaling.startAbonnement(K.PLANER.premium);
        if (r.ok) { const kk = K.hent(); K.aktiverPremium(kk, r.dage); K.gem(kk); visKonto(); }
      } catch (e) { alert(e.message); }
    };
    if (opsig) opsig.onclick = async () => {
      if (!confirm('Opsig Premium? Du beholder Premium til perioden udløber.')) return;
      const r = await MonaBetaling.opsig(); if (r.ok) { const kk = K.hent(); K.opsig(kk); K.gem(kk); visKonto(); }
    };
    if (genoptag) genoptag.onclick = () => { const kk = K.hent(); kk.opsagt = false; K.gem(kk); visKonto(); };
  }

  $('#kSlet') && ($('#kSlet').onclick = () => {
    if (!confirm('Slet kontoen på denne enhed?')) return;
    K.slet(); Object.assign(kladde, { praeferencer: [], gratisSerie: null, voksen: false, maksHede: 2 }); $('#oVoksen').checked = false; startOprettelse();
  });

  visKonto();
  if (location.hash === '#premium' && !$('#konto').hidden) setTimeout(() => $('#premium').scrollIntoView(), 50);
})();
