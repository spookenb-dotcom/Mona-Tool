// Mona – app-logik. Sider gemmes i browserens IndexedDB, så intet går tabt
// hvis telefonen genindlæser siden mens kameraet er åbent.
'use strict';
const $ = s => document.querySelector(s);
// side: {id, orig (blob), corners ([[x,y]x4] i orig, eller null), blob (udrettet), text, ocrDone, conf, chapter, chapterTitle,
//        ocr ({lines, width, height} fra genkendelsen), removed (fjernede sidetal/sidehoveder), chapterAuto, chapterManual}
let pages = [];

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
  pages = order.filter(id => byId[id]).map(id => {
    const p = byId[id]; if (!p.orig) p.orig = p.blob; // ældre version
    return { ...p, url: URL.createObjectURL(p.blob) };
  });
  if (book) { $('#title').value = book.title || ''; $('#author').value = book.author || ''; $('#lang').value = book.lang || 'dan'; }
  else if (window.MONA_LANG !== 'da') $('#lang').value = 'eng'; // ny bog: engelsk som standard i den engelske udgave
  render();
}

// ---------- Billed-hjælpere ----------
// Ældre Chrome/WebView (under ca. version 87) kender ikke imageOrientation: 'from-image' og kaster TypeError
async function bitmap(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch (e) { if (e && e.name === 'TypeError') return createImageBitmap(blob); throw e; }
}
async function blobToImg(blob) {
  const bmp = await bitmap(blob);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}
function imgToCanvas(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(img instanceof ImageData ? img : new ImageData(img.data, img.width, img.height), 0, 0);
  return c;
}
const canvasToBlob = (c, type, q) => new Promise(r => c.toBlob(r, type || 'image/jpeg', q || 0.9));
// Skalér store fotos ned (hurtigere, mindre hukommelse)
async function prepareImage(file, max) {
  max = max || 2600;
  const bmp = await bitmap(file).catch(() => null);
  if (!bmp) return file;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return (await canvasToBlob(c)) || file;
}
async function applyCorners(p) {
  if (!p.corners) { p.blob = p.orig; }
  else { const img = await blobToImg(p.orig); p.blob = await canvasToBlob(imgToCanvas(MonaImg.warp(img, p.corners))); }
  if (p.url) URL.revokeObjectURL(p.url);
  p.url = URL.createObjectURL(p.blob);
  p.ocrDone = false; p.conf = null; p.ocr = null; p.removed = null;
}
// Godtag automatisk fundne hjørner kun hvis de ser fornuftige ud
function sane(c, w, h) {
  if (!c) return false;
  const area = Math.abs(c.reduce((s, p, i) => { const q = c[(i + 1) % 4]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  return area > w * h * 0.2;
}

// ---------- Tilføj sider ----------
function newPage(orig) {
  return { id: Date.now() + '-' + Math.random().toString(36).slice(2), orig, corners: null, blob: orig,
    text: '', ocrDone: false, conf: null, chapter: pages.length === 0, chapterTitle: '', ocr: null, removed: null };
}
async function addFiles(files) {
  for (const f of files) {
    status(T('Behandler billede…'));
    const orig = await prepareImage(f);
    const p = newPage(orig);
    try { const img = await blobToImg(orig); const c = MonaImg.findPage(img); if (sane(c, img.width, img.height)) p.corners = c; } catch (e) { console.warn(e); }
    await applyCorners(p);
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
    li.querySelector('.pnum').textContent = T('Side {n}', { n: i + 1 });
    const st = li.querySelector('.pstate');
    if (!p.ocrDone) st.textContent = T('ikke genkendt endnu');
    else if (p.conf != null && p.conf < 70) { st.textContent = T('⚠ usikker ({p}%). Tag gerne billedet igen i bedre lys', { p: Math.round(p.conf) }); st.classList.add('warn'); }
    else st.textContent = T('✓ genkendt') + (p.conf != null ? ` (${Math.round(p.conf)}%)` : '');
    const chap = li.querySelector('.chap'), ct = li.querySelector('.chapTitle'), ta = li.querySelector('.text');
    chap.checked = !!p.chapter; ct.hidden = !p.chapter; ct.value = p.chapterTitle || ''; ta.value = p.text || '';
    li.querySelector('.auto').hidden = !(p.chapter && p.chapterAuto && !p.chapterManual);
    const rm = li.querySelector('.removed');
    if (p.removed && p.removed.length) {
      rm.hidden = false;
      rm.textContent = T('Fjernet fra e-bogen:') + ' ' + p.removed.map(r => `»${r.text}«` + ' ' + (r.kind === 'pagenum' ? T('(sidetal)') : T('(sidehoved)'))).join(', ');
    }
    chap.onchange = () => { p.chapter = chap.checked; p.chapterManual = true; ct.hidden = !p.chapter; savePage(p); render(); };
    ct.oninput = () => { p.chapterTitle = ct.value; p.chapterManual = true; savePage(p); };
    ta.oninput = () => { p.text = ta.value; savePage(p); };
    li.querySelector('.edit').onclick = async () => {
      const r = await editCorners(p.orig, p.corners); if (!r) return;
      p.orig = r.orig; p.corners = r.corners; await applyCorners(p); await savePage(p); render();
    };
    li.querySelector('.up').onclick = () => move(i, -1);
    li.querySelector('.down').onclick = () => move(i, 1);
    li.querySelector('.del').onclick = async () => {
      if (!confirm(T('Slet side {n}?', { n: i + 1 }))) return;
      URL.revokeObjectURL(p.url); pages.splice(i, 1);
      await tx('pages', 'readwrite', s => s.delete(p.id)); await saveOrder(); render();
    };
    ol.appendChild(li);
  });
  $('#sortBtn').hidden = pages.length < 2;
  status(pages.length ? T('{n} side(r), {k} genkendt.', { n: pages.length, k: pages.filter(p => p.ocrDone).length }) : T('Ingen sider endnu.'));
}
function move(i, d) {
  const j = i + d; if (j < 0 || j >= pages.length) return;
  [pages[i], pages[j]] = [pages[j], pages[i]]; saveOrder(); render();
}
function status(t) { $('#status').textContent = t; }

// ---------- Hjørne-redigering ----------
// Viser billedet med 4 trækbare hjørner. Returnerer {orig, corners} eller null.
function editCorners(origBlob, corners) {
  return new Promise(async resolve => {
    const modal = $('#edModal'), cv = $('#edCanvas'), ctx = cv.getContext('2d');
    let blob = origBlob, bmp = await bitmap(blob);
    let pts = corners ? corners.map(p => p.slice()) : null, drag = -1, scale = 1;
    const inset = () => { const w = bmp.width, h = bmp.height, m = 0.04; return [[w * m, h * m], [w * (1 - m), h * m], [w * (1 - m), h * (1 - m)], [w * m, h * (1 - m)]]; };
    if (!pts) pts = inset();
    function draw() {
      const wrap = $('#edWrap'), W = wrap.clientWidth, H = wrap.clientHeight;
      scale = Math.min(W / bmp.width, H / bmp.height);
      cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
      ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.rect(0, 0, cv.width, cv.height);
      pts.slice().reverse().forEach((p, i) => i ? ctx.lineTo(p[0] * scale, p[1] * scale) : ctx.moveTo(p[0] * scale, p[1] * scale));
      ctx.closePath(); ctx.fill('evenodd');
      ctx.strokeStyle = '#5fd38d'; ctx.lineWidth = 3; ctx.beginPath();
      pts.forEach((p, i) => i ? ctx.lineTo(p[0] * scale, p[1] * scale) : ctx.moveTo(p[0] * scale, p[1] * scale)); ctx.closePath(); ctx.stroke();
      pts.forEach(p => { ctx.beginPath(); ctx.arc(p[0] * scale, p[1] * scale, 14, 0, 7); ctx.fillStyle = 'rgba(95,211,141,.35)'; ctx.fill(); ctx.lineWidth = 3; ctx.stroke(); });
    }
    const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; };
    cv.onpointerdown = e => {
      const q = pos(e); let best = 1e9;
      pts.forEach((p, i) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < best) { best = d; drag = i; } });
      if (best * scale > 60) drag = -1; else cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = e => { if (drag < 0) return; const q = pos(e);
      pts[drag] = [Math.max(0, Math.min(bmp.width, q[0])), Math.max(0, Math.min(bmp.height, q[1]))]; draw(); };
    cv.onpointerup = cv.onpointercancel = () => { drag = -1; };
    const done = r => { modal.hidden = true; window.removeEventListener('resize', draw); resolve(r); };
    $('#edCancel').onclick = () => done(null);
    $('#edFull').onclick = () => { pts = [[0, 0], [bmp.width, 0], [bmp.width, bmp.height], [0, bmp.height]]; draw(); };
    $('#edRotate').onclick = async () => { // drej 90° med uret
      const c = document.createElement('canvas'); c.width = bmp.height; c.height = bmp.width;
      const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(bmp, 0, 0);
      const oh = bmp.height; pts = pts.map(([px, py]) => [oh - py, px]); pts = [pts[3], pts[0], pts[1], pts[2]];
      blob = await canvasToBlob(c); bmp = await createImageBitmap(blob); draw();
    };
    $('#edOk').onclick = () => {
      const full = pts.every((p, i) => Math.hypot(p[0] - [0, bmp.width, bmp.width, 0][i], p[1] - [0, 0, bmp.height, bmp.height][i]) < 2);
      done({ orig: blob, corners: full ? null : pts });
    };
    modal.hidden = false; window.addEventListener('resize', draw); requestAnimationFrame(draw);
  });
}

// ---------- Kamera med boks ----------
const PAGE_RATIO = 0.7; // bredde/højde for en typisk bogside
let stream = null, camTimer = null, shots = 0, autoMode = false, wakeLock = null;
async function openCamera(auto) {
  autoMode = !!auto;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
  } catch (e) {
    console.warn(e); alert(T('Kameraet kunne ikke åbnes. Bruger telefonens almindelige kamera i stedet.'));
    $('#camera').click(); return;
  }
  const v = $('#video'); v.srcObject = stream; await v.play().catch(() => {});
  $('#camModal').hidden = false; shots = 0; $('#camCount').textContent = ''; sessionJobs = [];
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { wakeLock = l; }).catch(() => {});
  detector.reset(); setAuto(autoMode);
  const track = stream.getVideoTracks()[0], caps = track.getCapabilities ? track.getCapabilities() : {};
  $('#camTorch').hidden = !caps.torch; let torch = false;
  $('#camTorch').onclick = () => { torch = !torch; track.applyConstraints({ advanced: [{ torch }] }).catch(() => {}); };
  layoutCam(); window.addEventListener('resize', layoutCam);
  startTimer();
}
function startTimer() { clearInterval(camTimer); camTimer = setInterval(autoMode ? checkFrameAuto : checkFrame, autoMode ? 200 : 500); }
// Placér boksen midt i videoen (i procent, så den passer til videoens pixels)
function guideRect() {
  const v = $('#video'), vw = v.videoWidth || 1080, vh = v.videoHeight || 1920;
  let h = vh * 0.88, w = h * PAGE_RATIO; if (w > vw * 0.9) { w = vw * 0.9; h = w / PAGE_RATIO; }
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h, vw, vh };
}
function layoutCam() {
  const v = $('#video'), wrap = $('#camWrap'); if (!v.videoWidth) { setTimeout(layoutCam, 100); return; }
  const maxW = window.innerWidth, maxH = window.innerHeight - 140, k = Math.min(maxW / v.videoWidth, maxH / v.videoHeight);
  wrap.style.width = v.videoWidth * k + 'px'; wrap.style.height = v.videoHeight * k + 'px';
  const g = guideRect(), el = $('#guide');
  Object.assign(el.style, { left: g.x / g.vw * 100 + '%', top: g.y / g.vh * 100 + '%', width: g.w / g.vw * 100 + '%', height: g.h / g.vh * 100 + '%' });
}
function grabFrame(maxSide) {
  const v = $('#video'), k = Math.min(1, (maxSide || 1e9) / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c;
}
let lastSharp = [];
function checkFrame() {
  const v = $('#video'); if (!v.videoWidth) return;
  const c = grabFrame(320), g = guideRect(), k = c.width / g.vw;
  const img = c.getContext('2d').getImageData(Math.round(g.x * k), Math.round(g.y * k), Math.round(g.w * k), Math.round(g.h * k));
  const luma = MonaImg.meanLuma(img), sharp = MonaImg.sharpness(img);
  lastSharp.push(sharp); if (lastSharp.length > 3) lastSharp.shift();
  const steady = lastSharp.length === 3 && Math.max(...lastSharp) / Math.max(1, Math.min(...lastSharp)) < 1.6;
  let msg, ok = false;
  if (luma < 70) msg = T($('#camTorch').hidden ? '🌑 For mørkt. Find mere lys' : '🌑 For mørkt. Find mere lys eller tænd 🔦');
  else if (luma > 245) msg = T('☀️ For lyst / genskin. Vip siden lidt');
  else if (!steady) msg = T('✋ Hold telefonen stille');
  else { msg = T('✓ Godt. Tryk for at tage billedet'); ok = true; }
  $('#camMsg').textContent = msg;
  $('#guide').classList.toggle('ok', ok); $('#guide').classList.toggle('bad', !ok);
}
// Find siden inden for boksen (lidt luft rundt om); ellers bruges boksen selv
async function cornersInGuide(blob, c, g, k, box) {
  const img = await blobToImg(blob), s = img.width / c.width;
  let corners = box.map(([x, y]) => [x * s, y * s]);
  try {
    const found = MonaImg.findPage(img);
    const tol = g.w * k * s * 0.18;
    if (found && sane(found, img.width, img.height) && found.every((p, i) => Math.hypot(p[0] - corners[i][0], p[1] - corners[i][1]) < tol * 1.6)) corners = found;
  } catch (e) { console.warn(e); }
  return corners;
}
async function shoot() {
  if (autoMode) return quickShot(true);
  detector.shot(guideThumb(), performance.now()); // så Auto ikke tager samme side igen
  const c = grabFrame(), g = guideRect(), k = c.width / g.vw;
  const box = [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h]].map(([x, y]) => [x * k, y * k]);
  // flash-effekt
  $('#camWrap').style.opacity = .3; setTimeout(() => $('#camWrap').style.opacity = 1, 120);
  let blob = await canvasToBlob(c);
  if (Math.max(c.width, c.height) > 2600) blob = await prepareImage(blob);
  const corners = await cornersInGuide(blob, c, g, k, box);
  clearInterval(camTimer);
  const r = await editCorners(blob, corners);
  camTimer = setInterval(checkFrame, 500);
  if (!r) return;
  const p = newPage(r.orig); p.corners = r.corners; await applyCorners(p);
  pages.push(p); await savePage(p); await saveOrder(); render();
  shots++; $('#camCount').textContent = T('{n} side(r)', { n: shots });
}
function closeCamera() {
  clearInterval(camTimer); window.removeEventListener('resize', layoutCam);
  if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('#camModal').hidden = true;
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  if (queue.length || busy) status(T('Behandler de sidste {n} billede(r)…', { n: queue.length + 1 }));
  queueDone().then(render);
}

// ---------- Hurtig-scanning (serie): tager selv billedet når siden er vendt ----------
let detector = MonaBatch.createDetector(), queue = [], busy = false, sessionJobs = [], drainWaiters = [];
function setAuto(on) {
  autoMode = on;
  $('#camAuto').classList.toggle('on', on); $('#camAuto').textContent = T(on ? '⚡ Auto: til' : '⚡ Auto: fra');
  $('#camUndo').hidden = !on || !sessionJobs.length; $('#camHold').hidden = !on;
  if (!on) $('#camLast').hidden = true;
  if (stream) startTimer();
}
function guideThumb() {
  const c = grabFrame(360), g = guideRect(), k = c.width / g.vw;
  const img = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  return MonaBatch.thumb(img, { x: g.x * k, y: g.y * k, w: g.w * k, h: g.h * k });
}
function checkFrameAuto() {
  const v = $('#video'); if (!v.videoWidth || !stream) return;
  const t = guideThumb(), r = detector.feed(t, performance.now());
  const msgs = {
    dark: T($('#camTorch').hidden ? '🌑 For mørkt. Find mere lys' : '🌑 For mørkt. Find mere lys eller tænd 🔦'),
    turn: T(sessionJobs.length ? '📖 Vend siden' : '📖 Læg bogen i boksen'),
    moving: T('✋ Hold stille…'), hold: T('⏳ Holder stille…'), capture: '📸'
  };
  $('#camMsg').textContent = msgs[r.state];
  $('#camHold').firstElementChild.style.width = (r.state === 'hold' ? r.progress * 100 : 0) + '%';
  $('#guide').classList.toggle('ok', r.state === 'hold' || r.state === 'capture');
  $('#guide').classList.toggle('bad', r.state === 'dark');
  if (r.capture) quickShot(false);
}
let audioCtx = null;
function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), gn = audioCtx.createGain(); o.frequency.value = 1100; gn.gain.value = 0.08;
    o.connect(gn).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + 0.07);
  } catch (e) { /* lyd er ikke vigtig */ }
}
// Tag billedet med det samme (uden hjørne-redigering) og behandl det i baggrunden
async function quickShot(manual) {
  if (!stream) return;
  const c = grabFrame(), g = guideRect(), k = c.width / g.vw;
  if (manual) detector.shot(guideThumb(), performance.now());
  $('#camWrap').style.opacity = .3; setTimeout(() => $('#camWrap').style.opacity = 1, 120);
  if (navigator.vibrate) navigator.vibrate(40); beep();
  const blob = await canvasToBlob(c);
  const last = $('#camLast'); if (last.src) URL.revokeObjectURL(last.src);
  last.src = URL.createObjectURL(blob); last.hidden = false;
  const job = { id: null, blob, c: { width: c.width, height: c.height }, g, k }; c.width = c.height = 0;
  queue.push(job); sessionJobs.push(job); shots++; updateCount(); drain();
}
function updateCount() {
  $('#camCount').textContent = T('{n} side(r)', { n: shots }) + (queue.length > 1 ? T(' · behandler {n}', { n: queue.length }) : '');
  $('#camUndo').hidden = !autoMode || !sessionJobs.length;
}
async function drain() {
  if (busy) return; busy = true;
  while (queue.length) {
    const job = queue[0];
    try {
      let blob = job.blob;
      if (Math.max(job.c.width, job.c.height) > 2600) blob = await prepareImage(blob);
      const box = [[job.g.x, job.g.y], [job.g.x + job.g.w, job.g.y], [job.g.x + job.g.w, job.g.y + job.g.h], [job.g.x, job.g.y + job.g.h]].map(([x, y]) => [x * job.k, y * job.k]);
      const corners = await cornersInGuide(blob, job.c, job.g, job.k, box);
      if (!job.cancelled) {
        const p = newPage(blob); p.corners = corners; await applyCorners(p);
        pages.push(p); job.id = p.id; await savePage(p); await saveOrder();
        if (!stream) render();
      }
    } catch (e) { console.error(e); }
    queue.shift(); updateCount();
  }
  busy = false; drainWaiters.splice(0).forEach(f => f());
}
const queueDone = () => (queue.length || busy) ? new Promise(r => drainWaiters.push(r)) : Promise.resolve();
async function undoShot() {
  const job = sessionJobs.pop(); if (!job) return;
  job.cancelled = true; shots = Math.max(0, shots - 1); detector.undo();
  await queueDone();
  const i = pages.findIndex(p => p.id === job.id);
  if (i >= 0) { const [p] = pages.splice(i, 1); URL.revokeObjectURL(p.url); await tx('pages', 'readwrite', s => s.delete(p.id)); await saveOrder(); }
  $('#camLast').hidden = true; updateCount();
  $('#camMsg').textContent = T('↶ Sidste billede fjernet. Læg siden i boksen igen');
}

// ---------- Tekstgenkendelse (Tesseract.js) ----------
let worker = null, workerLang = null;
async function getWorker(lang, onProgress) {
  if (worker && workerLang === lang) return worker;
  if (worker) await worker.terminate();
  status(T('Henter sprogdata (første gang tager det lidt tid)…'));
  // På nogle gamle WebViews fejler workeren uden at give besked, så vi venter højst 90 sekunder
  let timer;
  const start = Tesseract.createWorker(lang, 1, { logger: m => m.status === 'recognizing text' && onProgress(m.progress) });
  const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(
    T('Tekstgenkendelsen kunne ikke starte inden for 90 sekunder. Tjek internetforbindelsen, eller prøv en nyere browser'))), 90000); });
  try { worker = await Promise.race([start, timeout]); }
  catch (e) { worker = null; workerLang = null; start.then(w => w.terminate()).catch(() => {}); throw e; }
  finally { clearTimeout(timer); }
  workerLang = lang; return worker;
}
async function runOcr(all) {
  const todo = pages.filter(p => all || !p.ocrDone);
  if (!todo.length) { status(T('Alle sider er allerede genkendt.')); return true; }
  const prog = $('#progress'); prog.hidden = false; prog.value = 0;
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  try {
    let n = 0;
    const w = await getWorker($('#lang').value, f => { prog.value = (n + f) / todo.length; });
    for (const p of todo) {
      status(T('Genkender side {p} ({n} af {k})…', { p: pages.indexOf(p) + 1, n: n + 1, k: todo.length }));
      let img = await blobToImg(p.blob);
      img = upscaleSmall(img);                       // små billeder genkendes bedre lidt forstørret
      if ($('#enhance').checked) img = MonaImg.enhance(img);
      const { data } = await w.recognize(imgToCanvas(img), {}, { text: true, blocks: true });
      const lines = [];
      (data.blocks || []).forEach(b => b.paragraphs.forEach(pa => pa.lines.forEach(l => {
        if (l.confidence > 25 && /[\p{L}\p{N}]/u.test(l.text)) // drop støj-linjer
          lines.push({ text: l.text.trim(), ...l.bbox, conf: Math.round(l.confidence),
            words: (l.words || []).map(wd => ({ text: wd.text, conf: Math.round(wd.confidence) })) });
      })));
      p.ocr = { lines, width: img.width, height: img.height };
      p.text = lines.length ? MonaEpub.layoutToText(lines) : data.text.trim();
      p.conf = data.confidence; p.ocrDone = true; await savePage(p);
      n++; prog.value = n / todo.length; render();
    }
    const info = await finishText(todo);
    render();
    const bad = todo.filter(p => p.conf < 70).length;
    status(T('Færdig. {n} side(r) genkendt.', { n: todo.length }) + (bad ? ' ' + T('{n} side(r) er usikre, se ⚠.', { n: bad }) : '') + info + ' ' + T('Læs teksten igennem og ret fejl.'));
    return true;
  } catch (e) {
    console.error(e); status(T('Fejl under genkendelse: {e}. Kræver internet første gang.', { e: e.message || e }));
    return false;
  } finally {
    prog.hidden = true; document.querySelectorAll('button').forEach(b => b.disabled = false);
  }
}

// Forstør små billeder, så teksten bliver mindst ca. 2400 punkter høj (højst 2x)
function upscaleSmall(img) {
  const side = Math.max(img.width, img.height); if (side >= 1800) return img;
  const k = Math.min(2, 2400 / side), src = imgToCanvas(img), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
}
// Efterbehandling for hele bogen: ret danske OCR-fejl, fjern sidetal/sidehoveder, find kapitler.
// Bruger alle siders genkendte linjer (sidehoveder går igen på tværs af sider), men ændrer kun siderne i `done`.
async function finishText(done) {
  const auto = $('#autoChap').checked;
  const res = MonaText.finishBook(pages.map(p => p.ocr || null), {
    lang: $('#lang').value, removePageNumbers: $('#rmNums').checked, removeHeaders: $('#rmNums').checked, chapters: auto });
  let fixes = 0, removed = 0, found = 0;
  for (const p of done) {
    const r = res[pages.indexOf(p)]; if (!r) continue;
    p.text = r.text; p.removed = r.removed; fixes += r.fixes; removed += r.removed.length;
    if (auto && !p.chapterManual) {
      const first = pages.indexOf(p) === 0;
      p.chapterAuto = !!r.chapter; p.chapter = first || !!r.chapter; p.chapterTitle = r.chapter ? r.chapter.title : '';
      if (r.chapter) found++;
    }
    await savePage(p);
  }
  return (found ? ' ' + T('Fandt {n} kapitelstart(er).', { n: found }) : '') + (removed ? ' ' + T('Fjernede {n} sidetal/sidehoveder.', { n: removed }) : '') +
    (fixes ? ' ' + T('Rettede {n} ord.', { n: fixes }) : '');
}

// ---------- Eksport ----------
function bookPages() {
  return pages.map(p => ({ text: p.text, chapter: !!p.chapter, chapterTitle: p.chapter ? (p.chapterTitle || '').trim() : null }));
}
function fileName(ext) { return (($('#title').value || T('bog')).trim().replace(/[\\/:*?"<>|]+/g, '') || T('bog')) + ext; }
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// Byg EPUB'en i hukommelsen. Returnerer {blob, chapters} eller null hvis der ingen tekst er.
async function buildEpub() {
  if (!pages.some(p => p.text.trim())) return null;
  const chapters = MonaEpub.buildChapters(bookPages(), { removePageNumbers: $('#rmNums').checked, removeHeaders: $('#rmNums').checked, lang: bookLang() });
  const cover = $('#useCover').checked && pages[0] ? await pages[0].blob.arrayBuffer() : null;
  const blob = await MonaEpub.makeEpub({ title: $('#title').value.trim(), author: $('#author').value.trim(), lang: bookLang(), chapters,
    cover: cover && new Uint8Array(cover), coverType: pages[0] && pages[0].blob.type }, JSZip, 'blob');
  return { blob, chapters, cover: cover ? new Blob([cover], { type: pages[0].blob.type || 'image/jpeg' }) : null };
}
function bookLang() { return { dan: 'da', 'dan+eng': 'da', eng: 'en', nor: 'no', swe: 'sv', deu: 'de' }[$('#lang').value] || 'da'; }
async function makeEpub() {
  const r = await buildEpub();
  if (!r) { alert(T('Der er ingen tekst endnu. Kør tekstgenkendelse først.')); return; }
  download(r.blob, fileName('.epub'));
  status(T('E-bog gemt med {n} kapitel/kapitler.', { n: r.chapters.length }));
}
// Læg e-bogen i biblioteket og åbn den i den indbyggede læser
async function openInReader() {
  const r = await buildEpub();
  if (!r) { alert(T('Der er ingen tekst endnu. Kør tekstgenkendelse først.')); return; }
  const title = $('#title').value.trim() || T('Uden titel');
  const book = await MonaLib.saveEpub({ title, author: $('#author').value.trim(), epub: r.blob, cover: r.cover });
  location.href = 'laeser.html#bog=' + book.id;
}
function makeTxt() {
  const chapters = MonaEpub.buildChapters(bookPages(), { removePageNumbers: $('#rmNums').checked, removeHeaders: $('#rmNums').checked, lang: bookLang() });
  const t = [$('#title').value, $('#author').value, ''].concat(chapters.map(c => '# ' + c.title + '\n\n' + c.paragraphs.join('\n\n'))).join('\n\n');
  download(new Blob([t], { type: 'text/plain;charset=utf-8' }), fileName('.txt'));
}

// ---------- Opstart ----------
const hasLiveCam = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && window.isSecureContext;
$('#scan').hidden = $('#scanFast').hidden = !hasLiveCam; $('#cameraFallback').hidden = hasLiveCam;
$('#scan').onclick = () => openCamera(false);
$('#scanFast').onclick = () => openCamera(true);
$('#camAuto').onclick = () => setAuto(!autoMode);
$('#camUndo').onclick = () => undoShot().catch(console.error);
$('#camShot').onclick = () => shoot().catch(e => { console.error(e); alert(T('Kunne ikke tage billedet:') + ' ' + e.message); });
$('#camClose').onclick = closeCamera;
$('#camera').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#files').onchange = e => { addFiles([...e.target.files].sort((a, b) => a.name.localeCompare(b.name, 'da', { numeric: true }))); e.target.value = ''; };
$('#ocr').onclick = () => runOcr(false);
$('#ocrAll').onclick = () => runOcr(true);
$('#epub').onclick = () => makeEpub().catch(e => { console.error(e); alert(T('Kunne ikke lave e-bog:') + ' ' + e.message); });
$('#toReader').onclick = () => openInReader().catch(e => { console.error(e); alert(T('Kunne ikke åbne i læseren:') + ' ' + e.message); });
$('#txt').onclick = makeTxt;
$('#clear').onclick = async () => {
  if (!confirm(T('Slet alle sider og tekst?'))) return;
  pages.forEach(p => URL.revokeObjectURL(p.url)); pages = [];
  await tx('pages', 'readwrite', s => s.clear()); await saveOrder(); render();
};
['#title', '#author', '#lang'].forEach(s => $(s).addEventListener('change', saveMeta));
window.MonaApp = {
  // Bruges af lydbog.js (scanner -> e-bog -> lydbog med ét tryk)
  runOcr, buildEpub, fileName, download, status, bookLang,
  pageCount: () => pages.length, needsOcr: () => pages.some(p => !p.ocrDone),
  title: () => $('#title').value.trim(), author: () => $('#author').value.trim(),
  // Til sortering (sorter.js)
  get pages() { return pages; },
  async setOrder(arr) { pages = arr; await saveOrder(); render(); },
  async remove(ids) {
    const set = new Set(ids);
    pages.filter(p => set.has(p.id)).forEach(p => URL.revokeObjectURL(p.url));
    pages = pages.filter(p => !set.has(p.id));
    await tx('pages', 'readwrite', s => ids.forEach(id => s.delete(id))); await saveOrder(); render();
  }
};
load();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
