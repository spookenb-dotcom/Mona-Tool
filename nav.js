// MONA – fælles navigation: tre faner (Bibliotek, Mine bøger, Konto).
// Telefon: smal topbjælke + fanebjælke i bunden. PC (bred skærm): menu i venstre side.
// Indlæses lige efter <body>, så i18n.js oversætter teksterne sammen med resten af siden.
(function () {
  'use strict';
  if (document.querySelector('.monaNav')) return;
  const side = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const BIB = ['', 'bibliotek', 'serier', 'boeger'];
  function aktiv() {
    if (side.startsWith('laeser')) return 'mine';
    if (side.startsWith('konto')) return BIB.includes(location.hash.slice(1)) ? 'bibliotek' : 'konto';
    return 'konto'; // scanner, privatliv og handelsbetingelser hører under Konto
  }
  const faner = [
    ['bibliotek', 'konto.html#bibliotek', '📚', 'Bibliotek'],
    ['mine', 'laeser.html', '📖', 'Mine bøger'],
    ['konto', 'konto.html#konto', '👤', 'Konto'],
  ];
  const top = document.createElement('div');
  top.className = 'mnTop';
  top.innerHTML = '<a class="mnLogo" href="konto.html#bibliotek" aria-label="MONA" data-noi18n>MONA</a><span class="mnHoejre"><span data-langbtn></span><a class="mnAvatar" href="konto.html#konto" aria-label="Konto" hidden></a></span>';
  const nav = document.createElement('nav');
  nav.className = 'monaNav'; nav.setAttribute('aria-label', 'MONA');
  nav.innerHTML = '<a class="mnLogo" href="konto.html#bibliotek" data-noi18n>MONA</a>' + faner.map(([id, href, ikon, tekst]) =>
    `<a class="mnFane" data-fane="${id}" href="${href}"><span class="mnIkon" aria-hidden="true">${ikon}</span><span class="mnTekst">${tekst}</span></a>`).join('');
  document.body.prepend(top);
  document.body.appendChild(nav);
  document.documentElement.classList.add('medNav');

  function marker() {
    const a = aktiv();
    nav.querySelectorAll('.mnFane').forEach(f => {
      const valgt = f.dataset.fane === a;
      f.classList.toggle('valgt', valgt);
      if (valgt) f.setAttribute('aria-current', 'page'); else f.removeAttribute('aria-current');
    });
  }
  // Avatar med forbogstav, når der er en konto på enheden.
  function avatar() {
    let k = null; try { k = JSON.parse(localStorage.getItem('mona-konto')); } catch (e) { /* */ }
    const el = top.querySelector('.mnAvatar');
    el.hidden = !k;
    if (k) el.textContent = ((k.navn || '').trim()[0] || '★').toUpperCase();
  }
  marker(); avatar();
  addEventListener('hashchange', marker);
  addEventListener('mona-konto', avatar); addEventListener('storage', avatar);

  // Skjul navigationen, mens man læser en bog (læserens egen topbjælke tager over).
  function foelgLaeser() {
    const laes = document.getElementById('readView');
    if (!laes || !window.MutationObserver) return;
    const opdater = () => document.documentElement.classList.toggle('mnLaeser', !laes.hidden);
    new MutationObserver(opdater).observe(laes, { attributes: true, attributeFilter: ['hidden'] });
    opdater();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', foelgLaeser); else foelgLaeser();
})();
