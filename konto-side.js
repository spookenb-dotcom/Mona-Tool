// Mona Tool – siden "Min konto": oprettelse, serier, anbefalinger, stemmer og abonnement.
'use strict';
(function () {
  const $ = s => document.querySelector(s);
  const K = MonaKonto, KAT = MonaKatalog;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MIN_ORD = 3;
  const kladde = { praeferencer: [], gratisSerie: null };

  // ---------- Fælles byggeklodser ----------
  function chips(boks, valgte, onSkift) {
    boks.innerHTML = KAT.NOEGLEORD.map(k =>
      `<button type="button" class="chip${valgte.includes(k.id) ? ' valgt' : ''}" data-id="${k.id}" aria-pressed="${valgte.includes(k.id)}">${esc(k.navn)}</button>`).join('');
    boks.onclick = e => {
      const b = e.target.closest('.chip'); if (!b) return;
      const i = valgte.indexOf(b.dataset.id);
      if (i < 0) valgte.push(b.dataset.id); else valgte.splice(i, 1);
      b.classList.toggle('valgt', i < 0); b.setAttribute('aria-pressed', i < 0);
      onSkift(valgte);
    };
  }
  function serieKort(s, { knap, maerke, praef } = {}) {
    const fælles = (s.noegleord || []).filter(k => (praef || []).includes(k));
    return `<div class="serie" data-id="${s.id}" style="--s:${s.farve}">
      <div class="omslag"><span>${esc(s.titel)}</span></div>
      <div class="sInfo">
        <div class="sTop"><strong>${esc(s.titel)}</strong>${maerke ? `<span class="maerke">${maerke}</span>` : ''}</div>
        <p>${esc(s.beskrivelse)}</p>
        <p class="hint">${s.boeger.length} noveller · ${s.noegleord.map(k => fælles.includes(k) ? `<b>${esc(KAT.ordNavn(k))}</b>` : esc(KAT.ordNavn(k))).join(', ')}</p>
        ${knap || ''}
      </div></div>`;
  }
  function eksempelNote() { return KAT.EKSEMPEL ? '<p class="hint eksempel">Serierne her er eksempler, indtil de rigtige serier er lagt ind.</p>' : ''; }
  function anbefalinger(k) {
    const serier = KAT.anbefal(KAT.SERIER, k.praeferencer, [k.gratisSerie]).filter(s => s.point > 0).slice(0, 3);
    const klassikere = KAT.anbefal(KAT.KLASSIKERE, k.praeferencer).filter(b => b.point > 0).slice(0, 4);
    const premium = K.erPremium(k);
    let h = '';
    if (serier.length) {
      h += '<h3>Serier</h3><div class="serier">' + serier.map(s => serieKort(s, { praef: k.praeferencer,
        maerke: premium ? 'Inkluderet' : 'Premium',
        knap: premium ? '' : '<a class="btn" href="#premium">Lås op med Premium</a>' })).join('') + '</div>';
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
    const liste = KAT.anbefal(KAT.SERIER, kladde.praeferencer);
    const bedste = liste[0] && liste[0].point;
    $('#oSerier').innerHTML = liste.map(s => serieKort(s, { praef: kladde.praeferencer,
      maerke: s.point && s.point === bedste ? 'Passer til dig' : '',
      knap: `<button class="btn vaelg${kladde.gratisSerie === s.id ? ' primary' : ''}" data-serie="${s.id}">${kladde.gratisSerie === s.id ? '✓ Valgt' : 'Vælg gratis'}</button>` })).join('') + eksempelNote();
    $('#oOpret').disabled = !kladde.gratisSerie;
  }
  function startOprettelse() {
    $('#opret').hidden = false; $('#konto').hidden = true;
    chips($('#oOrd'), kladde.praeferencer, v => { $('#oOrdNaeste').disabled = v.length < MIN_ORD; });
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
      const k = K.opret({ navn: $('#oNavn').value, email: $('#oEmail').value, praeferencer: kladde.praeferencer.slice(), gratisSerie: kladde.gratisSerie });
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

    // Serier: gratis-serien først, derefter resten (låst uden Premium).
    const egne = KAT.SERIER.filter(s => K.harSerie(k, s.id));
    const laaste = KAT.SERIER.filter(s => !K.harSerie(k, s.id));
    $('#kSerier').innerHTML = egne.map(s => serieKort(s, { praef: k.praeferencer,
      maerke: s.id === k.gratisSerie ? 'Din gratis serie' : 'Premium',
      knap: `<ol class="boeger">${s.boeger.map(b => `<li>${esc(b)} <span class="hint">· kommer snart</span></li>`).join('')}</ol>` })).join('') +
      (laaste.length ? `<details class="laaste"><summary>${laaste.length} serier mere med Premium</summary><div class="serier">` +
        laaste.map(s => serieKort(s, { praef: k.praeferencer, maerke: '🔒 Premium' })).join('') + '</div></details>' : '') + eksempelNote();

    $('#kAnbefalet').innerHTML = anbefalinger(k);

    const praef = k.praeferencer.slice();
    chips($('#kOrd'), praef, v => { const kk = K.hent(); kk.praeferencer = v.slice(); K.gem(kk); $('#kAnbefalet').innerHTML = anbefalinger(kk); });

    visStemmer(k);
    visPlaner(k);

    $('#kSync').checked = premium && !!k.sync; $('#kSync').disabled = !premium;
    $('#kSyncHint').textContent = premium
      ? 'Prototype: der er endnu ingen server at synkronisere med. Valget huskes til den er klar.'
      : 'Kræver Premium.';
    $('#kSync').onchange = () => { const kk = K.hent(); kk.sync = $('#kSync').checked; K.gem(kk); };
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
    K.slet(); kladde.praeferencer.length = 0; kladde.gratisSerie = null; startOprettelse();
  });

  visKonto();
  if (location.hash === '#premium' && !$('#konto').hidden) setTimeout(() => $('#premium').scrollIntoView(), 50);
})();
