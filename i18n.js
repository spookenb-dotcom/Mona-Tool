// Mona – sprog (i18n). English is the main language; Danish can be chosen with the language button.
// The texts in the code are written in Danish and work as keys: T('Dansk tekst') gives the English text
// from EN below when the language is English. Static HTML and HTML that the scripts insert are translated
// automatically when a text node (or placeholder/title/aria-label/alt) matches a key exactly.
// Elements with data-i18n are translated as a whole (their innerHTML is the key), for text with <b>, <i>, links etc.
// Elements inside [data-noi18n] (book text, user input) are never translated.
// Blocks with data-lang="en" / data-lang="da" are shown only in that language (used for long texts such as legal pages).
(function (root) {
  'use strict';
  const KEY = 'mona-lang';
  const LANGS = ['en', 'da'];
  let lang = null;
  try { lang = root.localStorage && localStorage.getItem(KEY); } catch (e) { /* privat tilstand */ }
  try {
    const q = root.location && new URLSearchParams(location.search).get('lang');
    if (LANGS.includes(q)) { lang = q; try { localStorage.setItem(KEY, q); } catch (e) { /* */ } }
  } catch (e) { /* */ }
  if (!LANGS.includes(lang)) lang = 'en';

  const EN = root.MONA_EN || (typeof require === 'function' ? require('./i18n-en.js') : {});
  const norm = s => String(s).replace(/\s+/g, ' ').trim();
  const fill = (s, vars) => !vars ? s : s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

  function t(s, vars) {
    let r = s;
    if (lang === 'en' && s != null) {
      if (Object.prototype.hasOwnProperty.call(EN, s)) r = EN[s];
      else { const n = norm(s); if (Object.prototype.hasOwnProperty.call(EN, n)) r = EN[n]; }
    }
    return fill(r, vars);
  }
  // Plural helper: TN(n, 'en side', '{n} sider')
  function tn(n, one, many, vars) { return t(n === 1 ? one : many, Object.assign({ n }, vars)); }
  // Sprogets kode til toLocaleString, Intl osv.
  const locale = () => (lang === 'da' ? 'da-DK' : 'en-GB');

  function setLang(l) {
    if (!LANGS.includes(l)) return;
    try { localStorage.setItem(KEY, l); } catch (e) { /* */ }
    try { if (root.MonaAndroid && root.MonaAndroid.setLang) root.MonaAndroid.setLang(l); } catch (e) { /* */ }
    location.reload();
  }

  // ---------- DOM ----------
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE']);
  const has = k => Object.prototype.hasOwnProperty.call(EN, k);
  function skipped(el) {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (SKIP.has(e.nodeName) || e.hasAttribute('data-noi18n')) return true;
    }
    return false;
  }
  function trText(node) {
    const v = node.nodeValue; if (!v || !/[A-Za-zÆØÅæøå]/.test(v)) return;
    const k = norm(v); if (!has(k)) return;
    const out = v.match(/^\s*/)[0] + EN[k] + v.match(/\s*$/)[0];
    if (out !== v) node.nodeValue = out;
  }
  function trAttrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v) { const k = norm(v); if (has(k) && EN[k] !== v) el.setAttribute(a, EN[k]); }
    }
  }
  function trWhole(el) {
    const k = norm(el.innerHTML);
    if (has(k) && EN[k] !== el.innerHTML) el.innerHTML = EN[k];
  }
  function translate(rootNode) {
    if (lang !== 'en' || !rootNode) return;
    if (rootNode.nodeType === 3) { if (!skipped(rootNode.parentElement)) trText(rootNode); return; }
    if (rootNode.nodeType !== 1 && rootNode.nodeType !== 9 && rootNode.nodeType !== 11) return;
    if (rootNode.nodeType === 1 && skipped(rootNode)) return;
    const els = rootNode.querySelectorAll ? rootNode.querySelectorAll('[data-i18n]') : [];
    if (rootNode.nodeType === 1 && rootNode.hasAttribute('data-i18n')) trWhole(rootNode);
    els.forEach(el => { if (!skipped(el.parentElement)) trWhole(el); });
    const w = document.createTreeWalker(rootNode, 5 /* SHOW_ELEMENT | SHOW_TEXT */, {
      acceptNode: n => (n.nodeType === 1 && (SKIP.has(n.nodeName) || n.hasAttribute('data-noi18n')) ? 2 /* REJECT */ : 1),
    });
    if (rootNode.nodeType === 1) trAttrs(rootNode);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeType === 3) trText(n); else { trAttrs(n); if (n.content && n.content.nodeType === 11) translate(n.content); }
    }
  }

  function langButton() {
    if (document.querySelector('.langBtn')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'langBtn'; b.setAttribute('data-noi18n', '');
    b.textContent = lang === 'en' ? 'Dansk' : 'English';
    b.title = lang === 'en' ? 'Skift til dansk' : 'Switch to English';
    b.setAttribute('lang', lang === 'en' ? 'da' : 'en');
    b.onclick = () => setLang(lang === 'en' ? 'da' : 'en');
    const spot = document.querySelector('[data-langbtn]') || document.querySelector('header .headRow') || document.querySelector('header');
    if (spot) spot.appendChild(b);
  }

  function start() {
    // Blokke skrevet på begge sprog (fx juridiske tekster): vis kun den på det valgte sprog.
    document.querySelectorAll('[data-lang]').forEach(el => { el.hidden = el.getAttribute('data-lang') !== lang; });
    translate(document.body);
    if (document.title) document.title = t(document.title);
    langButton();
    if (lang === 'en' && root.MutationObserver) {
      new MutationObserver(list => {
        for (const m of list) {
          if (m.type === 'childList') m.addedNodes.forEach(translate);
          else if (m.type === 'characterData') { if (!skipped(m.target.parentElement)) trText(m.target); }
          else if (m.type === 'attributes' && !skipped(m.target)) trAttrs(m.target);
        }
      }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    }
  }

  if (root.document) {
    document.documentElement.lang = lang;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    // Hold Android-appens egne tekster (dialoger, offline-side) på samme sprog.
    try { if (root.MonaAndroid && root.MonaAndroid.setLang) root.MonaAndroid.setLang(lang); } catch (e) { /* */ }
  }

  const api = { lang, t, tn, setLang, translate, locale, EN };
  root.MONA_LANG = lang;
  root.T = t; root.TN = tn;
  root.MonaI18n = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
