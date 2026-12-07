// Mona Tool – betaling (STUB). Der trækkes ingen penge, og ingen kortdata sendes nogen steder.
// Den rigtige løsning skal gå gennem en server og fx Stripe Checkout. Se BETALING.md for hvad der skal til.
(function (root) {
  'use strict';
  const TILSTAND = 'demo'; // 'demo' | 'stripe'

  // Viser et test-kasseapparat. Løser til {ok:true, dage:30} hvis brugeren gennemfører, ellers {ok:false}.
  function demoKasse(plan) {
    return new Promise(res => {
      const m = document.createElement('div');
      m.className = 'kModal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
      m.innerHTML = `<div class="kBoks kKasse">
        <div class="kDemo">PROTOTYPE · der trækkes ingen penge</div>
        <h2>Mona Premium</h2>
        <p class="kPris"><strong>${plan.pris} kr.</strong> om ${plan.interval}en, inkl. moms</p>
        <label>Kortnummer <input value="4242 4242 4242 4242" disabled></label>
        <div class="row kTo"><label>Udløb <input value="12/30" disabled></label><label>CVC <input value="123" disabled></label></div>
        <p class="hint">I den rigtige app åbner her Stripes sikre betalingsside med kort, MobilePay, Apple Pay og Google Pay.</p>
        <div class="row"><button class="btn primary" data-ok>Gennemfør testkøb</button><button class="btn" data-luk>Annuller</button></div>
      </div>`;
      const luk = ok => { m.remove(); res(ok ? { ok: true, dage: 30 } : { ok: false }); };
      m.querySelector('[data-ok]').onclick = () => luk(true);
      m.querySelector('[data-luk]').onclick = () => luk(false);
      m.addEventListener('click', e => { if (e.target === m) luk(false); });
      document.body.appendChild(m);
    });
  }

  const MonaBetaling = {
    TILSTAND,
    async startAbonnement(plan) {
      if (TILSTAND === 'demo') return demoKasse(plan);
      // Rigtig version (skitse): serveren opretter en Stripe Checkout Session og svarer med dens adresse.
      // const r = await fetch('/api/betaling/checkout', { method: 'POST', credentials: 'include',
      //   headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: plan.id }) });
      // location.href = (await r.json()).url;   // Premium aktiveres først når serveren får Stripes webhook.
      throw new Error('Rigtig betaling er ikke sat op endnu.');
    },
    async opsig() {
      if (TILSTAND === 'demo') return { ok: true };
      // Rigtig version: send brugeren til Stripes kundeportal, hvor abonnementet kan opsiges eller kortet skiftes.
      // const r = await fetch('/api/betaling/portal', { method: 'POST', credentials: 'include' }); location.href = (await r.json()).url;
      throw new Error('Rigtig betaling er ikke sat op endnu.');
    },
  };
  root.MonaBetaling = MonaBetaling;
})(window);
