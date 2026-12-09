// Mona – indbygget læser (EPUB) og lydbogsafspiller (MP3/M4B).
// Alt foregår i browseren; bøger og lydfiler ligger i IndexedDB på enheden (se bibliotek.js).
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const Lib = window.MonaLib;

// ================= Hjælpere =================
function fmtTime(s) {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}
function libStatus(t) { $('#libStatus').textContent = t ? T(t) : ''; }
const urls = new Set(); // objekt-URL'er til den åbne bog, frigives når bogen lukkes
function objUrl(blob) { const u = URL.createObjectURL(blob); urls.add(u); return u; }
function freeUrls() { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); }
const sortName = (a, b) => a.name.localeCompare(b.name, 'da', { numeric: true });

// ================= EPUB =================
// Stier i zip-filen: løs "../billeder/a.jpg" op i forhold til filen, der henviser til den
function resolvePath(base, href) {
  const parts = base.split('/'); parts.pop();
  for (const seg of decodeURIComponent(href).split('/')) {
    if (seg === '..') parts.pop(); else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  return parts.join('/');
}
const xml = s => new DOMParser().parseFromString(s, 'application/xml');
const byLocal = (doc, name) => [...doc.getElementsByTagName('*')].filter(e => e.localName === name);

async function openEpub(blob) {
  const zip = await JSZip.loadAsync(blob);
  const file = p => zip.file(p) || zip.file(Object.keys(zip.files).find(k => k.toLowerCase() === p.toLowerCase()) || '\0');
  const text = async p => { const f = file(p); if (!f) throw new Error(T('Mangler {p} i e-bogen', { p })); return f.async('string'); };
  const container = xml(await text('META-INF/container.xml'));
  const opfPath = byLocal(container, 'rootfile')[0].getAttribute('full-path');
  const opf = xml(await text(opfPath));
  const meta = n => (byLocal(opf, n)[0] || {}).textContent || '';
  const manifest = {};
  byLocal(opf, 'item').forEach(it => {
    manifest[it.getAttribute('id')] = { href: resolvePath(opfPath, it.getAttribute('href')), type: it.getAttribute('media-type') || '', props: it.getAttribute('properties') || '' };
  });
  const spine = byLocal(opf, 'itemref').filter(r => r.getAttribute('linear') !== 'no')
    .map(r => manifest[r.getAttribute('idref')]).filter(m => m && /html/.test(m.type));
  // Indholdsfortegnelse: EPUB3 nav, ellers EPUB2 NCX
  let toc = [];
  const navItem = Object.values(manifest).find(m => m.props.split(/\s+/).includes('nav'));
  try {
    if (navItem) {
      const d = new DOMParser().parseFromString(await text(navItem.href), 'application/xhtml+xml');
      const nav = byLocal(d, 'nav').find(n => (n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || n.getAttribute('epub:type') || '') === 'toc') || byLocal(d, 'nav')[0];
      if (nav) toc = byLocal(nav, 'a').map(a => ({ title: a.textContent.replace(/\s+/g, ' ').trim(), href: resolvePath(navItem.href, a.getAttribute('href') || '') }));
    }
    if (!toc.length) {
      const tocId = (byLocal(opf, 'spine')[0] || { getAttribute: () => null }).getAttribute('toc');
      const ncx = (tocId && manifest[tocId]) || Object.values(manifest).find(m => m.type === 'application/x-dtbncx+xml');
      if (ncx) {
        const d = xml(await text(ncx.href));
        toc = byLocal(d, 'navPoint').map(np => ({
          title: ((byLocal(np, 'text')[0] || {}).textContent || '').trim(),
          href: resolvePath(ncx.href, (byLocal(np, 'content')[0] || { getAttribute: () => '' }).getAttribute('src') || '')
        }));
      }
    }
  } catch (e) { console.warn('Indholdsfortegnelse kunne ikke læses', e); }
  toc = toc.filter(t => t.title).map(t => {
    const [path, frag] = t.href.split('#');
    return { title: t.title, spine: spine.findIndex(s => s.href === path), frag: frag || '' };
  }).filter(t => t.spine >= 0);
  // Forside
  let coverItem = Object.values(manifest).find(m => m.props.split(/\s+/).includes('cover-image'));
  if (!coverItem) {
    const cm = byLocal(opf, 'meta').find(m => m.getAttribute('name') === 'cover');
    if (cm) coverItem = manifest[cm.getAttribute('content')];
  }
  let cover = null;
  if (coverItem && coverItem.type.startsWith('image/') && file(coverItem.href)) cover = new Blob([await file(coverItem.href).async('uint8array')], { type: coverItem.type });
  return { zip, file, opfPath, manifest, spine, toc, cover, title: meta('title').trim(), author: meta('creator').trim(), lang: meta('language').trim() };
}

// Sikker gengivelse: kun almindelige tekst-tags overlever; scripts, formularer, styles og
// event-attributter fjernes. Billeder hentes fra zip-filen som blob-URL'er.
const KEEP = new Set(('p div span h1 h2 h3 h4 h5 h6 em i b strong u s sub sup small big br hr blockquote pre code ul ol li dl dt dd ' +
  'table thead tbody tfoot tr td th caption figure figcaption img a section article aside header footer nav abbr cite q del ins mark center').split(' '));
const DROP = new Set('script style link meta iframe object embed form input button textarea select option video audio canvas template noscript head title math'.split(' '));
const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,dt,dd,figcaption,td,th';

async function renderSpine(book, idx, target) {
  const item = book.spine[idx];
  const src = await book.file(item.href).async('string');
  let doc = new DOMParser().parseFromString(src, 'application/xhtml+xml');
  if (doc.getElementsByTagName('parsererror').length) doc = new DOMParser().parseFromString(src, 'text/html');
  const body = byLocal(doc, 'body')[0] || doc.documentElement;
  const frag = document.createDocumentFragment();
  const jobs = [];
  const loadImg = (el, href) => {
    const p = resolvePath(item.href, href.split('#')[0]); const f = book.file(p);
    if (!f) return;
    const type = (Object.values(book.manifest).find(m => m.href === p) || {}).type || 'image/jpeg';
    jobs.push(f.async('uint8array').then(b => { el.src = objUrl(new Blob([b], { type })); }));
  };
  function walk(node, out) {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out.appendChild(document.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName.toLowerCase();
      if (DROP.has(tag)) continue;
      if (tag === 'svg') { // forside-sider bruger ofte <svg><image href="..."/></svg>
        const im = byLocal(n, 'image')[0];
        const href = im && (im.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || im.getAttribute('href'));
        if (href) { const img = document.createElement('img'); img.alt = ''; loadImg(img, href); out.appendChild(img); }
        continue;
      }
      if (!KEEP.has(tag)) { walk(n, out); continue; } // ukendt tag: behold indholdet
      const el = document.createElement(tag);
      const id = n.getAttribute('id'); if (id) el.id = 'e-' + id;
      for (const a of ['colspan', 'rowspan', 'lang', 'dir', 'alt', 'title']) { const v = n.getAttribute(a); if (v != null) el.setAttribute(a, v); }
      if (tag === 'img') { const s = n.getAttribute('src'); if (s && !/^[a-z]+:/i.test(s)) loadImg(el, s); el.loading = 'lazy'; }
      if (tag === 'a') {
        const h = n.getAttribute('href') || '';
        if (/^https?:/i.test(h)) { el.href = h; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
        else if (h) { // intern henvisning til anden fil/afsnit i bogen
          const [p, f] = h.split('#');
          const target = p ? book.spine.findIndex(s => s.href === resolvePath(item.href, p)) : idx;
          if (target >= 0) { el.href = '#'; el.dataset.spine = target; el.dataset.frag = f || ''; }
        }
      }
      walk(n, el); out.appendChild(el);
    }
  }
  walk(body, frag);
  target.replaceChildren(frag);
  await Promise.all(jobs).catch(e => console.warn(e));
}

// ================= Bibliotek =================
async function showLibrary() {
  stopTts();
  $('#readView').hidden = true; $('#libView').hidden = false; $('#tocPanel').hidden = $('#setPanel').hidden = $('#ttsPanel').hidden = true;
  document.body.className = 'lib';
  if (location.hash) history.replaceState(null, '', location.pathname);
  await renderLibrary();
}
let libUrls = [];
async function renderLibrary() {
  libUrls.forEach(u => URL.revokeObjectURL(u)); libUrls = [];
  const books = await Lib.all();
  const ul = $('#books'); ul.replaceChildren();
  $('#empty').hidden = books.length > 0;
  for (const b of books) {
    const li = $('#bookTpl').content.firstElementChild.cloneNode(true);
    const img = li.querySelector('.cover img');
    if (b.cover) { const u = URL.createObjectURL(b.cover); libUrls.push(u); img.src = u; li.querySelector('.ph').hidden = true; } else img.hidden = true;
    li.querySelector('.btitle').textContent = b.title || 'Uden titel';
    li.querySelector('.bauthor').textContent = b.author || '';
    const pos = await Lib.getPos(b.id);
    const bits = [];
    if (b.epub) bits.push(T('📖 e-bog'));
    if (b.audio && b.audio.length) bits.push(T('🎧 lydbog') + (pos.chapter != null ? ' ' + T('(kap. {n})', { n: pos.chapter + 1 }) : ''));
    li.querySelector('.bprog').textContent = bits.join(' · ');
    li.querySelector('.read').hidden = !b.epub;
    li.querySelector('.listen').hidden = !(b.audio && b.audio.length);
    li.querySelector('.cover').onclick = () => openBook(b.id, b.epub ? 'read' : 'listen');
    li.querySelector('.read').onclick = () => openBook(b.id, 'read');
    li.querySelector('.listen').onclick = () => openBook(b.id, 'listen');
    li.querySelector('.addA input').onchange = e => { addAudio([...e.target.files], b.id); e.target.value = ''; };
    li.querySelector('.del').onclick = async () => {
      if (!confirm(T('Fjern "{t}" fra biblioteket på denne enhed?', { t: b.title }))) return;
      await Lib.remove(b.id); renderLibrary();
    };
    ul.appendChild(li);
  }
  // Bøger fra kontoen, som endnu ikke er hentet til denne enhed (læst på en anden enhed).
  const fjerne = window.MonaSync ? MonaSync.fjerne() : [];
  for (const r of fjerne) {
    const s = MonaKatalog.SERIER.find(x => x.id === r.serie), info = (s.boeger || []).find(b => b.nr === r.nr);
    if (!info) continue;
    const li = $('#bookTpl').content.firstElementChild.cloneNode(true);
    li.classList.add('fjern');
    const cov = li.querySelector('.cover');
    cov.innerHTML = `<span class="omslag" style="--s:${s.farve}"><canvas data-omslag="${s.id}"></canvas><span></span></span>`;
    cov.querySelector('.omslag > span').textContent = s.titel;
    li.querySelector('.btitle').textContent = MonaSerier.bogTitel(s, r.nr, { meta: { titel: info.titel } }, r.smagsproeve);
    li.querySelector('.bauthor').textContent = '';
    const pct = r.pos && r.pos.pct != null ? ' · ' + T('{p} % af bogen', { p: r.pos.pct }) : '';
    li.querySelector('.bprog').textContent = T('☁️ Fra din konto') + pct;
    ['.listen', '.addA', '.del'].forEach(sel => li.querySelector(sel).remove());
    const aabn = async () => {
      li.querySelector('.bprog').textContent = T('Henter bogen …');
      try { const id = await MonaSync.aabn(r, t => { li.querySelector('.bprog').textContent = t; }); openBook(id, 'read'); }
      catch (e) { li.querySelector('.bprog').textContent = T('Bogen kunne ikke åbnes: {e}. Kræver internet første gang.', { e: e.message }); }
    };
    cov.onclick = aabn; li.querySelector('.read').onclick = aabn;
    ul.appendChild(li);
  }
  $('#empty').hidden = books.length + fjerne.length > 0;
}
// Når kontoen er hentet (eller ændret på en anden enhed), opdateres listen.
addEventListener('mona-sync', () => { if (!$('#libView').hidden) renderLibrary(); });

async function addEpubs(files) {
  for (const f of files) {
    libStatus(T('Læser {f} …', { f: f.name }));
    try {
      const book = await openEpub(f);
      await Lib.saveEpub({ title: book.title || f.name.replace(/\.epub$/i, ''), author: book.author, epub: f, cover: book.cover });
    } catch (e) { console.error(e); alert(T('Kunne ikke åbne {f}. Er det en EPUB-fil?', { f: f.name }) + '\n\n' + e.message); }
  }
  libStatus(files.length ? 'E-bog tilføjet.' : '');
  renderLibrary();
}

// Lydfiler: én M4B med kapitler, eller flere MP3 (ét kapitel pr. fil, sorteret efter nummer/filnavn).
async function addAudio(files, bookId) {
  if (!files.length) return;
  libStatus('Læser lydfiler …');
  const items = [];
  for (const f of files) items.push({ file: f, meta: await MonaAudioMeta.readMeta(f) });
  items.sort((a, b) => (a.meta.track && b.meta.track && a.meta.track !== b.meta.track) ? a.meta.track - b.meta.track : sortName(a.file, b.file));
  const first = items[0].meta;
  let book = bookId ? await Lib.get(bookId) : null;
  const albumTitle = first.album || (items.length === 1 ? first.title : '') || '';
  if (!book) book = await Lib.findByTitle(albumTitle);
  if (!book) {
    const name = albumTitle || MonaAudioMeta.titleFromName(items[0].file.name);
    book = { id: Lib.newId(), added: Date.now(), title: name, author: first.artist || first.albumArtist || '', epub: null, cover: null };
  }
  if (book.audio && book.audio.length && !confirm(T('"{t}" har allerede en lydbog. Erstat den med de nye filer?', { t: book.title }))) { libStatus(''); return; }
  book.audio = items.map(it => ({ name: it.file.name, title: it.meta.title || MonaAudioMeta.titleFromName(it.file.name), blob: it.file }));
  // Kapitler: fra M4B-kapitelmærker, ellers ét pr. fil
  const chapters = [];
  items.forEach((it, track) => {
    if (it.meta.chapters && it.meta.chapters.length) it.meta.chapters.forEach(c => chapters.push({ title: c.title, track, start: c.start }));
    else chapters.push({ title: book.audio[track].title, track, start: 0 });
  });
  book.audioChapters = chapters;
  if (!book.cover) book.cover = (items.find(it => it.meta.cover) || { meta: {} }).meta.cover || null;
  if (!book.author) book.author = first.artist || first.albumArtist || '';
  await Lib.put(book); Lib.persist();
  await Lib.setPos(book.id, { chapter: 0, time: 0 });
  libStatus(T('Lydbog tilføjet til "{t}" ({n} kapitler).', { t: book.title, n: chapters.length }));
  renderLibrary();
}

// ================= Læser =================
let cur = null;       // {meta (bog fra biblioteket), epub (åbnet), spineIdx, pos}
const prefs = Object.assign({ size: 112, theme: 'lys', font: 'serif', lh: 1.65, ttsRate: 1, ttsVoice: '' }, JSON.parse(localStorage.getItem('mona-laeser') || '{}'));
function savePrefs() { localStorage.setItem('mona-laeser', JSON.stringify(prefs)); applyPrefs(); dispatchEvent(new CustomEvent('mona-laeser-prefs')); }
// Indstillinger hentet fra kontoen (en anden enhed)
addEventListener('mona-indstillinger', () => { try { Object.assign(prefs, JSON.parse(localStorage.getItem('mona-laeser') || '{}')); } catch (e) { /* */ } applyPrefs(); });
function applyPrefs() {
  const r = document.documentElement.style;
  r.setProperty('--r-size', prefs.size + '%'); r.setProperty('--r-lh', prefs.lh);
  document.documentElement.dataset.theme = prefs.theme; document.documentElement.dataset.font = prefs.font;
  $('#fsVal').textContent = prefs.size + ' %';
  $$('.theme').forEach(b => b.classList.toggle('on', b.dataset.theme === prefs.theme));
  $$('.font').forEach(b => b.classList.toggle('on', b.dataset.font === prefs.font));
  $$('.lh').forEach(b => b.classList.toggle('on', +b.dataset.lh === +prefs.lh));
  $('#ttsRate').textContent = prefs.ttsRate.toFixed(1).replace('.', window.MONA_LANG === 'da' ? ',' : '.') + '×';
}

async function openBook(id, mode) {
  const meta = await Lib.get(id);
  if (!meta) { showLibrary(); return; }
  closeBook();
  cur = { meta, epub: null, spineIdx: 0, pos: await Lib.getPos(id) };
  history.replaceState(null, '', '#bog=' + id);
  $('#libView').hidden = true; $('#readView').hidden = false;
  document.body.className = 'reading';
  $('#rBook').textContent = meta.title; $('#rChap').textContent = '';
  $('#rText').replaceChildren(); $('#noBook').hidden = true;
  const hasText = !!meta.epub;
  ['#rTocBtn', '#rTtsBtn', '#rSetBtn'].forEach(s => { $(s).hidden = !hasText; });
  $('.rNav').hidden = !hasText;
  if (meta.audio && meta.audio.length) await loadAudio(meta, mode === 'listen');
  if (hasText) {
    try {
      cur.epub = await openEpub(meta.epub);
      $('#rText').lang = (cur.epub.lang || 'da').slice(0, 2);
      buildToc();
      const want = mode === 'listen' && audioCur ? spineForAudioChapter(audioCur.chapter) : null;
      await goSpine(want != null ? want : (cur.pos.spine || 0), want != null ? 0 : (cur.pos.frac || 0));
    } catch (e) { console.error(e); $('#rText').textContent = T('E-bogen kunne ikke åbnes:') + ' ' + e.message; }
  } else {
    $('#noBook').hidden = false; document.body.classList.add('audioOnly');
    if (meta.cover) { $('#bigCover').src = objUrlKeep(meta.cover); $('#bigCover').hidden = false; } else $('#bigCover').hidden = true;
    $('#plMore').hidden = false; $('#plExpand').textContent = '⌄'; // vis kapitellisten, når der kun er lyd
  }
}
function closeBook() {
  stopTts();
  if (cur) saveReadPos();
  unloadAudio();
  freeUrls(); cur = null;
}

function buildToc() {
  const ol = $('#tocList'); ol.replaceChildren();
  const entries = cur.epub.toc.length ? cur.epub.toc : cur.epub.spine.map((s, i) => ({ title: T('Del {n}', { n: i + 1 }), spine: i, frac: '' }));
  entries.forEach(t => {
    const li = document.createElement('li'); const b = document.createElement('button');
    b.textContent = t.title; b.dataset.spine = t.spine;
    b.onclick = () => { $('#tocPanel').hidden = true; goSpine(t.spine, 0, t.frag); };
    li.appendChild(b); ol.appendChild(li);
  });
}
function chapterTitle(idx) {
  let t = '';
  for (const e of cur.epub.toc) if (e.spine <= idx) t = e.title;
  return t;
}
async function goSpine(idx, frac, fragId) {
  if (!cur || !cur.epub) return;
  stopTts();
  idx = Math.max(0, Math.min(cur.epub.spine.length - 1, idx));
  cur.spineIdx = idx;
  freeUrls();
  await renderSpine(cur.epub, idx, $('#rText'));
  $('#rChap').textContent = chapterTitle(idx);
  $('#rPrev').disabled = idx === 0; $('#rNext').disabled = idx === cur.epub.spine.length - 1;
  $$('#tocList button').forEach(b => b.classList.toggle('on', +b.dataset.spine === idx));
  $('#rListen').hidden = !audioCur || audioChapterForSpine(idx) == null;
  requestAnimationFrame(() => {
    const el = fragId && document.getElementById('e-' + fragId);
    if (el) el.scrollIntoView(); else window.scrollTo(0, frac ? frac * (document.documentElement.scrollHeight - innerHeight) : 0);
    updatePct();
  });
  saveReadPos();
}
function scrollFrac() {
  const max = document.documentElement.scrollHeight - innerHeight;
  return max > 0 ? Math.min(1, scrollY / max) : 0;
}
function updatePct() {
  if (!cur || !cur.epub) return;
  const n = cur.epub.spine.length;
  // En side, der ikke kan rulles, er læst, når den vises. Ellers ender sidste side på (n-1)/n, fx 89 %.
  const max = document.documentElement.scrollHeight - innerHeight;
  const frac = max > 0 ? Math.min(1, scrollY / max) : 1;
  const pct = Math.round(((cur.spineIdx + frac) / n) * 100);
  $('#rPct').textContent = T('{p} % af bogen', { p: pct });
}
let saveT = 0;
function saveReadPos() {
  if (!cur || !cur.epub) return;
  clearTimeout(saveT);
  const id = cur.meta.id, spine = cur.spineIdx, frac = scrollFrac();
  const pct = Math.round(((spine + frac) / Math.max(1, cur.epub.spine.length)) * 100);
  saveT = setTimeout(() => Lib.setPos(id, { spine, frac, pct }), 400);
}

// ================= Læs højt (talesyntese) =================
const tts = { on: false, blocks: [], i: 0 };
function voices() { return 'speechSynthesis' in window ? speechSynthesis.getVoices() : []; }
function fillVoices() {
  const sel = $('#ttsVoice'); const lang = ($('#rText').lang || 'da').slice(0, 2);
  const vs = voices().slice().sort((a, b) => (b.lang.startsWith(lang) - a.lang.startsWith(lang)) || a.name.localeCompare(b.name));
  sel.replaceChildren(...vs.map(v => new Option(`${v.name} (${v.lang})`, v.voiceURI)));
  const best = vs.find(v => v.voiceURI === prefs.ttsVoice && v.lang.startsWith(lang)) || vs.find(v => v.lang.startsWith(lang));
  if (best) sel.value = best.voiceURI;
  $('#ttsMsg').textContent = !('speechSynthesis' in window) ? T('Denne browser kan ikke læse højt.')
    : !vs.length ? T('Ingen stemmer fundet endnu.')
    : !vs.some(v => v.lang.startsWith(lang)) ? T('Der er ingen stemme til bogens sprog på enheden. På Windows: Indstillinger › Tid og sprog › Tale › Tilføj stemmer. På Android: Indstillinger › Tekst til tale.') : '';
}
// Del teksten op i bidder: ét afsnit, men lange afsnit deles ved sætninger (nogle browsere
// stopper midt i meget lange tekster).
function ttsBlocks() {
  const out = [];
  $$('#rText ' + BLOCKS.split(',').join(',#rText ')).forEach(el => {
    if (el.querySelector(BLOCKS)) return; // kun inderste blokke
    const t = el.textContent.replace(/\s+/g, ' ').trim(); if (!t) return;
    const parts = t.length < 260 ? [t] : t.match(/[^.!?…]+[.!?…]+["»”']?\s*|[^.!?…]+$/g).reduce((acc, s) => {
      if (acc.length && (acc[acc.length - 1] + s).length < 260) acc[acc.length - 1] += s; else acc.push(s); return acc;
    }, []);
    parts.forEach(p => out.push({ el, text: p.trim() }));
  });
  if (!out.length) $$('#rText div').forEach(el => { // bøger uden <p>: brug inderste div'er
    if (el.querySelector('div')) return; const t = el.textContent.replace(/\s+/g, ' ').trim(); if (t) out.push({ el, text: t });
  });
  return out;
}
function startTts() {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  if (audioEl && !audioEl.paused) audioEl.pause();
  tts.blocks = ttsBlocks();
  // start ved første afsnit, der er synligt på skærmen
  const top = 70;
  tts.i = Math.max(0, tts.blocks.findIndex(b => b.el.getBoundingClientRect().bottom > top));
  tts.on = true; $('#ttsPanel').hidden = true; $('#rTtsBtn').classList.add('on'); showTtsBar(true);
  speakNext();
}
function speakNext() {
  $$('#rText .speaking').forEach(e => e.classList.remove('speaking'));
  if (!tts.on) return;
  if (tts.i >= tts.blocks.length) { // videre til næste kapitel
    if (cur && cur.epub && cur.spineIdx < cur.epub.spine.length - 1) {
      goSpine(cur.spineIdx + 1, 0).then(() => { tts.on = true; $('#rTtsBtn').classList.add('on'); showTtsBar(true); tts.blocks = ttsBlocks(); tts.i = 0; speakNext(); });
    } else stopTts();
    return;
  }
  const b = tts.blocks[tts.i];
  b.el.classList.add('speaking');
  const r = b.el.getBoundingClientRect();
  if (r.top < 60 || r.bottom > innerHeight - 80) b.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const u = new SpeechSynthesisUtterance(b.text);
  const v = voices().find(x => x.voiceURI === $('#ttsVoice').value);
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = $('#rText').lang || 'da';
  u.rate = prefs.ttsRate;
  u.onend = () => { if (tts.on && tts.blocks[tts.i] === b) { tts.i++; speakNext(); } };
  u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') { console.warn('Tale-fejl', e.error); tts.i++; speakNext(); } };
  speechSynthesis.speak(u);
}
function stopTts() {
  tts.on = false;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  $$('#rText .speaking').forEach(e => e.classList.remove('speaking'));
  const btn = $('#rTtsBtn'); if (btn) btn.classList.remove('on');
  showTtsBar(false);
}
// Synlig stop-knap, så længe der læses højt (panelet lukker, når oplæsningen starter).
function showTtsBar(on) {
  const bar = $('#ttsBar'); if (!bar) return;
  bar.hidden = !on;
  if (on) { const pl = $('#player'); bar.style.bottom = `calc(${pl && !pl.hidden ? pl.offsetHeight : 0}px + 1rem + env(safe-area-inset-bottom))`; }
}

// ================= Lydbogsafspiller =================
const audioEl = $('#audio');
let audioCur = null; // {book, chapters, chapter, track, url, sleepAt, sleepChap}
const RATES = [0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

async function loadAudio(meta, autoplay) {
  const chapters = meta.audioChapters && meta.audioChapters.length ? meta.audioChapters : meta.audio.map((a, i) => ({ title: a.title, track: i, start: 0 }));
  const pos = cur.pos;
  audioCur = { book: meta, chapters, chapter: Math.min(pos.chapter || 0, chapters.length - 1), track: -1, url: null, sleepAt: 0, sleepChap: false };
  $('#player').hidden = false;
  $('#plBook').textContent = meta.title + (meta.author ? ' · ' + meta.author : '');
  if (meta.cover) { $('#plCover').src = objUrlKeep(meta.cover); $('#plCover').hidden = false; } else $('#plCover').hidden = true;
  audioEl.defaultPlaybackRate = audioEl.playbackRate = pos.rate || 1; $('#plRate').textContent = fmtRate(audioEl.playbackRate);
  buildAudioList();
  const ch = chapters[audioCur.chapter];
  await setTrack(ch.track, pos.time != null && pos.chapter === audioCur.chapter ? pos.time : ch.start);
  updateAudioUi();
  setupMediaSession();
  if (autoplay) play();
}
// Forsiden til afspilleren må ikke frigives, når læseren skifter kapitel
let keepUrls = [];
function objUrlKeep(b) { const u = URL.createObjectURL(b); keepUrls.push(u); return u; }
function unloadAudio() {
  if (!audioCur) return;
  saveAudioPos(true);
  audioEl.pause(); audioEl.removeAttribute('src'); audioEl.load();
  if (audioCur.url) URL.revokeObjectURL(audioCur.url);
  keepUrls.forEach(u => URL.revokeObjectURL(u)); keepUrls = [];
  audioCur = null; $('#player').hidden = true; $('#plMore').hidden = true; clearSleep();
}
function setTrack(track, time) {
  return new Promise(res => {
    if (audioCur.track === track) { audioEl.currentTime = time || 0; res(); return; }
    const wasPlaying = !audioEl.paused;
    if (audioCur.url) URL.revokeObjectURL(audioCur.url);
    audioCur.track = track; audioCur.url = URL.createObjectURL(audioCur.book.audio[track].blob);
    audioEl.src = audioCur.url;
    const done = () => { audioEl.removeEventListener('loadedmetadata', done); audioEl.removeEventListener('error', done); try { audioEl.currentTime = time || 0; } catch (e) { /* */ } if (wasPlaying) play(); res(); };
    audioEl.addEventListener('loadedmetadata', done); audioEl.addEventListener('error', done);
  });
}
const fmtRate = r => String(r).replace('.', ',') + '×';
function play() { stopTts(); const p = audioEl.play(); if (p) p.catch(e => console.warn('Afspilning blokeret', e)); }
function chapterBounds(i) {
  const c = audioCur.chapters[i], n = audioCur.chapters[i + 1];
  const end = n && n.track === c.track ? n.start : (audioEl.duration || 0);
  return { start: c.start, end: Math.max(end, c.start) };
}
// Find kapitel ud fra spor + tid
function chapterAt(track, t) {
  let best = audioCur.chapter;
  audioCur.chapters.forEach((c, i) => { if (c.track === track && c.start <= t + 0.25) best = i; });
  if (audioCur.chapters[best].track !== track) best = audioCur.chapters.findIndex(c => c.track === track);
  return best;
}
async function goChapter(i, keepPlaying) {
  if (!audioCur) return;
  i = Math.max(0, Math.min(audioCur.chapters.length - 1, i));
  const playing = keepPlaying != null ? keepPlaying : !audioEl.paused;
  audioCur.chapter = i;
  await setTrack(audioCur.chapters[i].track, audioCur.chapters[i].start);
  if (playing) play();
  onChapterChange(); updateAudioUi(); saveAudioPos(true);
}
function onChapterChange() {
  $$('#plList button').forEach((b, k) => b.classList.toggle('on', k === audioCur.chapter));
  $('#plChap').textContent = audioCur.chapters[audioCur.chapter].title || T('Kapitel {n}', { n: audioCur.chapter + 1 });
  if ('mediaSession' in navigator) setMediaMeta();
  // Følg med i teksten
  if ($('#plFollow').checked && cur && cur.epub && !tts.on) {
    const s = spineForAudioChapter(audioCur.chapter);
    if (s != null && s !== cur.spineIdx) goSpine(s, 0);
  }
}
function buildAudioList() {
  const ol = $('#plList'); ol.replaceChildren();
  audioCur.chapters.forEach((c, i) => {
    const li = document.createElement('li'); const b = document.createElement('button');
    b.textContent = c.title || T('Kapitel {n}', { n: i + 1 });
    b.onclick = () => goChapter(i, true);
    li.appendChild(b); ol.appendChild(li);
  });
  onChapterChange();
}
function updateAudioUi() {
  if (!audioCur) return;
  const { start, end } = chapterBounds(audioCur.chapter);
  const t = audioEl.currentTime - start, len = end - start;
  $('#plCur').textContent = fmtTime(t);
  $('#plLeft').textContent = '−' + fmtTime(Math.max(0, len - t) / (audioEl.playbackRate || 1));
  if (!seeking) $('#plRange').value = len > 0 ? Math.round(t / len * 1000) : 0;
  $('#plPlay').textContent = audioEl.paused ? '▶' : '⏸';
  $('#plPlay').setAttribute('aria-label', T(audioEl.paused ? 'Afspil' : 'Pause'));
  $('#plPrev').disabled = audioCur.chapter === 0;
  $('#plNext').disabled = audioCur.chapter === audioCur.chapters.length - 1;
  if (audioCur.sleepAt) {
    const left = audioCur.sleepAt - Date.now();
    $('#plSleepLeft').textContent = left > 0 ? T('Stopper om {t}', { t: fmtTime(left / 1000) }) : '';
  }
}
let posT = 0;
function saveAudioPos(now) {
  if (!audioCur) return;
  const id = audioCur.book.id, data = { chapter: audioCur.chapter, time: audioEl.currentTime || 0, rate: audioEl.playbackRate };
  if (now) { Lib.setPos(id, data); return; }
  if (Date.now() - posT > 5000) { posT = Date.now(); Lib.setPos(id, data); }
}
function seekBy(sec) {
  if (!audioCur) return;
  audioEl.currentTime = Math.max(0, Math.min((audioEl.duration || 0) - 0.5, audioEl.currentTime + sec));
}
let seeking = false;
function clearSleep() { if (audioCur) { audioCur.sleepAt = 0; audioCur.sleepChap = false; } $('#plSleep').value = '0'; $('#plSleepLeft').textContent = ''; }

audioEl.addEventListener('timeupdate', () => {
  if (!audioCur) return;
  const c = chapterAt(audioCur.track, audioEl.currentTime);
  if (c !== audioCur.chapter) {
    if (audioCur.sleepChap) { audioEl.pause(); audioEl.currentTime = audioCur.chapters[c].start; clearSleep(); }
    audioCur.chapter = c; onChapterChange();
  }
  if (audioCur.sleepAt && Date.now() >= audioCur.sleepAt) { audioEl.pause(); clearSleep(); }
  updateAudioUi(); saveAudioPos(false);
});
audioEl.addEventListener('play', () => { updateAudioUi(); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; });
audioEl.addEventListener('pause', () => { updateAudioUi(); saveAudioPos(true); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; });
audioEl.addEventListener('ended', async () => {
  if (!audioCur) return;
  const next = audioCur.chapters.findIndex(c => c.track === audioCur.track + 1);
  if (audioCur.sleepChap) { clearSleep(); if (next >= 0) goChapter(next, false); return; }
  if (next >= 0) goChapter(next, true);
  else { saveAudioPos(true); updateAudioUi(); }
});
audioEl.addEventListener('ratechange', () => { $('#plRate').textContent = fmtRate(audioEl.playbackRate); });

function setMediaMeta() {
  if (!audioCur) return;
  const art = audioCur.book.cover && keepUrls[0] ? [{ src: keepUrls[0], type: audioCur.book.cover.type || 'image/jpeg' }] : [];
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: $('#plChap').textContent, artist: audioCur.book.author || '', album: audioCur.book.title, artwork: art });
  } catch (e) { /* ældre browsere */ }
}
function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const h = (a, f) => { try { ms.setActionHandler(a, f); } catch (e) { /* ikke understøttet */ } };
  h('play', play); h('pause', () => audioEl.pause());
  h('seekbackward', d => seekBy(-((d && d.seekOffset) || 15)));
  h('seekforward', d => seekBy((d && d.seekOffset) || 30));
  h('previoustrack', () => goChapter(audioCur.chapter - 1));
  h('nexttrack', () => goChapter(audioCur.chapter + 1));
  h('seekto', d => { if (d.seekTime != null) audioEl.currentTime = d.seekTime; });
  setMediaMeta();
}

// ---- Kobling mellem lydkapitel og tekst ----
// Lydbogsværktøjet laver ét lydkapitel pr. punkt i indholdsfortegnelsen. Vi matcher først på
// titel og ellers på nummer, når antallet passer.
function tocEntries() {
  if (!cur || !cur.epub) return [];
  return cur.epub.toc.length ? cur.epub.toc : [];
}
function spineForAudioChapter(i) {
  const toc = tocEntries(); if (!audioCur || !toc.length) return null;
  const t = Lib.norm(audioCur.chapters[i].title);
  const m = t && toc.find(e => Lib.norm(e.title) === t);
  if (m) return m.spine;
  if (toc.length === audioCur.chapters.length) return toc[i].spine;
  return null;
}
function audioChapterForSpine(spine) {
  const toc = tocEntries(); if (!audioCur || !toc.length) return null;
  let entry = -1; toc.forEach((e, k) => { if (e.spine <= spine) entry = k; });
  if (entry < 0) return null;
  const t = Lib.norm(toc[entry].title);
  const m = audioCur.chapters.findIndex(c => Lib.norm(c.title) === t);
  if (m >= 0) return m;
  return toc.length === audioCur.chapters.length ? entry : null;
}

// ================= Knapper og opstart =================
$('#addEpub').onchange = e => { addEpubs([...e.target.files]); e.target.value = ''; };
$('#addAudio').onchange = e => { addAudio([...e.target.files]); e.target.value = ''; };
$('#rBack').onclick = () => { closeBook(); showLibrary(); };
$('#rPrev').onclick = () => goSpine(cur.spineIdx - 1, 0);
$('#rNext').onclick = () => goSpine(cur.spineIdx + 1, 0);
function togglePanel(id) { ['#tocPanel', '#setPanel', '#ttsPanel'].forEach(p => { $(p).hidden = p === id ? !$(p).hidden : true; }); }
$('#rTocBtn').onclick = () => {
  togglePanel('#tocPanel');
  const on = $('#tocList button.on'); if (on) on.scrollIntoView({ block: 'center' });
};
$('#rSetBtn').onclick = () => togglePanel('#setPanel');
$('#rTtsBtn').onclick = () => { if (tts.on) { stopTts(); return; } fillVoices(); togglePanel('#ttsPanel'); };
$$('.pClose').forEach(b => { b.onclick = () => { b.closest('.panel').hidden = true; }; });
$('#fsMinus').onclick = () => { prefs.size = Math.max(70, prefs.size - 10); savePrefs(); };
$('#fsPlus').onclick = () => { prefs.size = Math.min(250, prefs.size + 10); savePrefs(); };
$$('.theme').forEach(b => { b.onclick = () => { prefs.theme = b.dataset.theme; savePrefs(); }; });
$$('.font').forEach(b => { b.onclick = () => { prefs.font = b.dataset.font; savePrefs(); }; });
$$('.lh').forEach(b => { b.onclick = () => { prefs.lh = +b.dataset.lh; savePrefs(); }; });
$('#ttsPlay').onclick = startTts;
$('#ttsStop').onclick = stopTts;
$('#ttsBarStop').onclick = stopTts;
$('#ttsSlower').onclick = () => { prefs.ttsRate = Math.max(0.5, Math.round((prefs.ttsRate - 0.1) * 10) / 10); savePrefs(); };
$('#ttsFaster').onclick = () => { prefs.ttsRate = Math.min(2.5, Math.round((prefs.ttsRate + 0.1) * 10) / 10); savePrefs(); };
$('#ttsVoice').onchange = () => { prefs.ttsVoice = $('#ttsVoice').value; savePrefs(); };
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { if (!$('#ttsPanel').hidden) fillVoices(); };
else $('#rTtsBtn').style.display = 'none';

// Interne links i bogen (fx fodnoter)
$('#rText').addEventListener('click', e => {
  const a = e.target.closest('a[data-spine]'); if (!a) return;
  e.preventDefault(); goSpine(+a.dataset.spine, 0, a.dataset.frag);
});
// Tryk på en tekst under oplæsning: læs videre derfra
$('#rText').addEventListener('dblclick', e => {
  if (!tts.on) return;
  const k = tts.blocks.findIndex(b => b.el.contains(e.target)); if (k < 0) return;
  speechSynthesis.cancel(); tts.i = k; setTimeout(speakNext, 50);
});

$('#plPlay').onclick = () => { if (audioEl.paused) play(); else audioEl.pause(); };
$('#plBack').onclick = () => seekBy(-15);
$('#plFwd').onclick = () => seekBy(30);
$('#plPrev').onclick = () => {
  // Tryk tidligt i kapitlet: forrige kapitel; ellers starten af dette
  const { start } = chapterBounds(audioCur.chapter);
  if (audioEl.currentTime - start > 5 || audioCur.chapter === 0) audioEl.currentTime = start; else goChapter(audioCur.chapter - 1);
};
$('#plNext').onclick = () => goChapter(audioCur.chapter + 1);
$('#plRate').onclick = () => {
  const i = RATES.indexOf(audioEl.playbackRate);
  audioEl.defaultPlaybackRate = audioEl.playbackRate = RATES[(i + 1) % RATES.length]; saveAudioPos(true);
};
$('#plExpand').onclick = () => {
  $('#plMore').hidden = !$('#plMore').hidden; $('#plExpand').textContent = $('#plMore').hidden ? '⌃' : '⌄';
  const on = $('#plList button.on'); if (on && !$('#plMore').hidden) on.scrollIntoView({ block: 'nearest' });
};
$('#plRange').addEventListener('input', () => {
  seeking = true;
  const { start, end } = chapterBounds(audioCur.chapter);
  $('#plCur').textContent = fmtTime($('#plRange').value / 1000 * (end - start));
});
$('#plRange').addEventListener('change', () => {
  const { start, end } = chapterBounds(audioCur.chapter);
  audioEl.currentTime = Math.min(end - 0.2, start + $('#plRange').value / 1000 * (end - start));
  seeking = false;
});
$('#plSleep').onchange = () => {
  const v = $('#plSleep').value;
  audioCur.sleepChap = v === 'chap'; audioCur.sleepAt = (v !== 'chap' && +v) ? Date.now() + v * 60000 : 0;
  $('#plSleepLeft').textContent = audioCur.sleepChap ? T('Stopper ved kapitlets slutning') : '';
  updateAudioUi();
};
setInterval(() => { if (audioCur && audioCur.sleepAt && audioEl.paused) updateAudioUi(); }, 1000);
$('#plFollow').onchange = () => { localStorage.setItem('mona-foelg', $('#plFollow').checked ? '1' : '0'); if ($('#plFollow').checked && audioCur) onChapterChange(); };
$('#plFollow').checked = localStorage.getItem('mona-foelg') !== '0';

// Læser: "Lyt herfra" starter lydbogen ved det kapitel, man læser
$('#rListen').addEventListener('click', () => {
  if (!audioCur || !cur || !cur.epub) return;
  const a = audioChapterForSpine(cur.spineIdx);
  if (a != null) goChapter(a, true);
});

let scrollT = 0;
addEventListener('scroll', () => { if (!cur) return; updatePct(); clearTimeout(scrollT); scrollT = setTimeout(saveReadPos, 300); }, { passive: true });
addEventListener('keydown', e => {
  if (!cur || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (e.key === ' ' && audioCur && !cur.epub) { e.preventDefault(); $('#plPlay').click(); }
  else if (e.key === 'ArrowRight' && cur.epub && scrollFrac() > 0.98) goSpine(cur.spineIdx + 1, 0);
  else if (e.key === 'ArrowLeft' && cur.epub && scrollY < 5) goSpine(cur.spineIdx - 1, 1);
  else if (e.key === 'Escape') ['#tocPanel', '#setPanel', '#ttsPanel'].forEach(p => { $(p).hidden = true; });
});
addEventListener('pagehide', () => { if (cur) { saveReadPos(); saveAudioPos(true); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && cur) saveAudioPos(true); });

applyPrefs();
(async () => {
  // Vent kort på kontoen, så en bog åbner, hvor du kom til på den anden enhed.
  if (window.MonaSync) await Promise.race([MonaSync.klar, new Promise(r => setTimeout(r, 2500))]);
  const m = location.hash.match(/bog=([\w-]+)/);
  if (m && await Lib.get(m[1])) openBook(m[1], /lyt=1/.test(location.hash) ? 'listen' : 'read'); else showLibrary();
})();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
