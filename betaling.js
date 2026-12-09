// Mona – betaling.
// 'polar': rigtig betaling via serveren (Polar Checkout). Polar-sandbox = testtilstand, der trækkes ingen penge.
// 'demo':   serveren er ikke sat op (config.js tom). Viser et test-kasseapparat, og intet sendes nogen steder.
(function (root) {
  'use strict';
  const TILSTAND = root.MonaServer && root.MonaServer.aktiv ? 'polar' : 'demo';

  // Viser et test-kasseapparat. Løser til {ok:true, dage} hvis brugeren gennemfører, ellers {ok:false}.
  function demoKasse(plan, produkt) {
    const aar = produkt === 'aar';
    return new Promise(res => {
      const m = document.createElement('div');
      m.className = 'kModal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
      m.innerHTML = `<div class="kBoks kKasse">
        <div class="kDemo">${T('PROTOTYPE · der trækkes ingen penge')}</div>
        <h2>${plan.navn}</h2>
        <p class="kPris">${T(aar ? '<strong>{p} kr.</strong> for et år, fornyes ikke, inkl. moms' : '<strong>{p} kr.</strong> om måneden, inkl. moms', { p: aar ? plan.prisAar : plan.pris })}</p>
        <label>${T('Kortnummer')} <input value="4242 4242 4242 4242" disabled></label>
        <div class="row kTo"><label>${T('Udløb')} <input value="12/30" disabled></label><label>CVC <input value="123" disabled></label></div>
        <p class="hint">${T(aar ? 'Når serveren er sat op, åbner her Polars sikre betalingsside. Betales én gang og fornyes ikke.' : 'Når serveren er sat op, åbner her Polars sikre betalingsside med kort, Apple Pay og Google Pay.')}</p>
        <div class="row"><button class="btn primary" data-ok>${T('Gennemfør testkøb')}</button><button class="btn" data-luk>${T('Annuller')}</button></div>
      </div>`;
      const luk = ok => { m.remove(); res(ok ? { ok: true, dage: aar ? 365 : 30 } : { ok: false }); };
      m.querySelector('[data-ok]').onclick = () => luk(true);
      m.querySelector('[data-luk]').onclick = () => luk(false);
      m.addEventListener('click', e => { if (e.target === m) luk(false); });
      document.body.appendChild(m);
    });
  }

  const MonaBetaling = {
    TILSTAND,
    // produkt: 'maaned' (abonnement) eller 'aar' (forudbetalt år, fornyes ikke).
    // I Polar-tilstand forlader brugeren siden; Premium tændes, når serveren får Polars besked.
    async koeb(plan, produkt, samtykke, kode) {
      if (TILSTAND === 'demo') return demoKasse(plan, produkt);
      const { url } = await root.MonaServer.checkout(produkt, !!samtykke, kode || undefined);
      location.href = url;
      return { ok: false, omdirigerer: true };
    },
    // Polars kundeportal: opsig, genoptag, skift kort, kvitteringer.
    async administrer() {
      if (TILSTAND === 'demo') return { ok: true };
      const { url } = await root.MonaServer.portal();
      location.href = url;
      return { ok: false, omdirigerer: true };
    },
  };
  root.MonaBetaling = MonaBetaling;
})(window);
