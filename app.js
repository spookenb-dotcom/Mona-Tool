// Mona Tool – app-logik. Sider gemmes i browserens IndexedDB, så intet går tabt
// hvis telefonen genindlæser siden mens kameraet er åbent.
'use strict';
const $ = s => document.querySelector(s);
let pages = []; // {id, blob, url, text, ocrDone, chapter, chapterTitle}

// ---------- Lagring (IndexedDB) ----------
const db = new Promise((res, rej) => {
  const r = indexedDB.open('mona-tool', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('pages', { keyPath: 'id' }); r.result.createObjectStore('meta'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function tx(store, mode, fn) {
  const d = await db;
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode); const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error);
  });
}
function savePage(p) { const { url, ...rest } = p; return tx('pages', 'readwrite', s => s.put(rest)); }
function saveOrder() { return tx('meta', 'readwrite', s => s.put(pages.map(p => p.id), 'order')); }
function saveMeta() {
  return tx('meta', 'readwrite', s => s.put({ title: $('#title').value, author: $('#author').value, lang: $('#lang').value }, 'book'));
}
async function load() {
  const all = await tx('pages', 'readonly', s => s.getAll()) || [];
  const order = await tx('meta', 'readonly', s => s.get('order')) || [];
  const book = await tx('meta', 'readonly', s => s.get('book'));
  const byId = Object.fromEntries(all.map(p => [p.id, p]));
  pages = order.filter(id => byId[id]).map(id => ({ ...byId[id], url: URL.createObjectURL(byId[id].blob) }));
  if (book) { $('#title').value = book.title || ''; $('#author').value = book.author || ''; $('#lang').value = book.lang || 'dan'; }
  render();
}

// ---------- Billeder ----------
// Skalér store mobilfotos ned (hurtigere OCR, mindre hukommelse)
async function prepareImage(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) return file;
  const max = 2600, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', 0.9));
}
async function addFiles(files) {
  for (const f of files) {
    const blob = await prepareImage(f);
    const p = { id: Date.now() + '-' + Math.random().toString(36).slice(2), blob, text: '', ocrDone: false,
      chapter: pages.length === 0, chapterTitle: '' };
    p.url = URL.createObjectURL(blob);
    pages.push(p); await savePage(p);
  }
  await saveOrder(); render();
}

// ---------- Visning ----------
function render() {
  const ol = $('#pages'); ol.innerHTML = '';
  pages.forEach((p, i) => {
    const li = $('#pageTpl').content.firstElementChild.cloneNode(true);
    li.querySelector('img').src = p.url;
    li.querySelector('.pnum').textContent = 'Side ' + (i + 1);
    li.querySelector('.pstate').textContent = p.ocrDone ? '✓ genkendt' : 'ikke genkendt endnu';
    const chap = li.querySelector('.chap'), ct = li.querySelector('.chapTitle'), ta = li.querySelector('.text');
    chap.checked = !!p.chapter; ct.hidden = !p.chapter; ct.value = p.chapterTitle || ''; ta.value = p.text || '';
    chap.onchange = () => { p.chapter = chap.checked; ct.hidden = !p.chapter; savePage(p); };
    ct.oninput = () => { p.chapterTitle = ct.value; savePage(p); };
    ta.oninput = () => { p.text = ta.value; savePage(p); };
    li.querySelector('.up').onclick = () => move(i, -1);
    li.querySelector('.down').onclick = () => move(i, 1);
    li.querySelector('.del').onclick = async () => {
      if (!confirm('Slet side ' + (i + 1) + '?')) return;
      URL.revokeObjectURL(p.url); pages.splice(i, 1);
      await tx('pages', 'readwrite', s => s.delete(p.id)); await saveOrder(); render();
    };
    ol.appendChild(li);
  });
  status(pages.length ? `${pages.length} side(r), ${pages.filter(p => p.ocrDone).length} genkendt.` : 'Ingen sider endnu.');
}
function move(i, d) {
  const j = i + d; if (j < 0 || j >= pages.length) return;
  [pages[i], pages[j]] = [pages[j], pages[i]]; saveOrder(); render();
}
function status(t) { $('#status').textContent = t; }

// ---------- Tekstgenkendelse (Tesseract.js) ----------
let worker = null, workerLang = null;
async function getWorker(lang, onProgress) {
  if (worker && workerLang === lang) return worker;
  if (worker) await worker.terminate();
  status('Henter sprogdata (første gang tager det lidt tid)…');
  worker = await Tesseract.createWorker(lang, 1, { logger: m => m.status === 'recognizing text' && onProgress(m.progress) });
  workerLang = lang; return worker;
}
async function runOcr(all) {
  const todo = pages.filter(p => all || !p.ocrDone);
  if (!todo.length) { status('Alle sider er allerede genkendt.'); return; }
  const prog = $('#progress'); prog.hidden = false; prog.value = 0;
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  try {
    let n = 0;
    const w = await getWorker($('#lang').value, f => { prog.value = (n + f) / todo.length; });
    for (const p of todo) {
      status(`Genkender side ${pages.indexOf(p) + 1} (${n + 1} af ${todo.length})…`);
      const { data } = await w.recognize(p.blob, {}, { text: true, blocks: true });
      const lines = [];
      (data.blocks || []).forEach(b => b.paragraphs.forEach(pa => pa.lines.forEach(l => lines.push({ text: l.text, ...l.bbox }))));
      p.text = lines.length ? MonaEpub.layoutToText(lines) : data.text.trim(); p.ocrDone = true; await savePage(p);
      n++; prog.value = n / todo.length; render();
    }
    status(`Færdig. ${todo.length} side(r) genkendt. Læs teksten igennem og ret fejl.`);
  } catch (e) {
    console.error(e); status('Fejl under genkendelse: ' + (e.message || e) + '. Kræver internet første gang.');
  } finally {
    prog.hidden = true; document.querySelectorAll('button').forEach(b => b.disabled = false);
  }
}

// ---------- Eksport ----------
function bookPages() {
  return pages.map(p => ({ text: p.text, chapter: !!p.chapter, chapterTitle: p.chapter ? (p.chapterTitle || '').trim() : null }));
}
function fileName(ext) { return (($('#title').value || 'bog').trim().replace(/[\\/:*?"<>|]+/g, '') || 'bog') + ext; }
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function makeEpub() {
  if (!pages.some(p => p.text.trim())) { alert('Der er ingen tekst endnu. Kør tekstgenkendelse først.'); return; }
  const chapters = MonaEpub.buildChapters(bookPages(), { removePageNumbers: $('#rmNums').checked });
  const cover = $('#useCover').checked && pages[0] ? await pages[0].blob.arrayBuffer() : null;
  const lang = { dan: 'da', 'dan+eng': 'da', eng: 'en', nor: 'no', swe: 'sv', deu: 'de' }[$('#lang').value] || 'da';
  const blob = await MonaEpub.makeEpub({ title: $('#title').value.trim(), author: $('#author').value.trim(), lang, chapters,
    cover: cover && new Uint8Array(cover), coverType: pages[0] && pages[0].blob.type }, JSZip, 'blob');
  download(blob, fileName('.epub'));
  status(`E-bog gemt med ${chapters.length} kapitel/kapitler.`);
}
function makeTxt() {
  const chapters = MonaEpub.buildChapters(bookPages(), { removePageNumbers: $('#rmNums').checked });
  const t = [$('#title').value, $('#author').value, ''].concat(chapters.map(c => '# ' + c.title + '\n\n' + c.paragraphs.join('\n\n'))).join('\n\n');
  download(new Blob([t], { type: 'text/plain;charset=utf-8' }), fileName('.txt'));
}

// ---------- Opstart ----------
$('#camera').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#files').onchange = e => { addFiles([...e.target.files].sort((a, b) => a.name.localeCompare(b.name, 'da', { numeric: true }))); e.target.value = ''; };
$('#ocr').onclick = () => runOcr(false);
$('#ocrAll').onclick = () => runOcr(true);
$('#epub').onclick = () => makeEpub().catch(e => { console.error(e); alert('Kunne ikke lave e-bog: ' + e.message); });
$('#txt').onclick = makeTxt;
$('#clear').onclick = async () => {
  if (!confirm('Slet alle sider og tekst?')) return;
  pages.forEach(p => URL.revokeObjectURL(p.url)); pages = [];
  await tx('pages', 'readwrite', s => s.clear()); await saveOrder(); render();
};
['#title', '#author', '#lang'].forEach(s => $(s).addEventListener('change', saveMeta));
load();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
