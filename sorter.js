// Mona – sortér sider bagefter: træk og slip, vælg flere, vend rækkefølge,
// sortér efter sidetal og find dubletter. Virker med mus og touch.
'use strict';
(function () {
  const $ = s => document.querySelector(s);
  const cache = new Map(); // id -> {url, sig, blob}  (små miniaturer, kun i hukommelsen)
  let order = [], sel = new Set(), dups = [], placing = false;

  async function mini(p) {
    const c0 = cache.get(p.id); if (c0 && c0.blob === p.blob) return c0;
    let bmp;
    try { bmp = await createImageBitmap(p.blob, { resizeWidth: 220, resizeQuality: 'medium' }); }
    catch (e) { bmp = await createImageBitmap(p.blob); }
    const k = Math.min(1, 220 / bmp.width), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const sig = MonaBatch.thumb(ctx.getImageData(0, 0, c.width, c.height));
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.75));
    if (c0) URL.revokeObjectURL(c0.url);
    const m = { url: URL.createObjectURL(b), sig, blob: p.blob }; cache.set(p.id, m); return m;
  }

  function info(t) { $('#sortInfo').textContent = t; }
  function defaultInfo() {
    if (placing) return info(T('Tryk på den side, de {n} valgte skal stå foran. Eller tryk "Til sidst".', { n: sel.size }));
    const n = dups.filter(Boolean).length;
    info((sel.size ? T('{n} valgt.', { n: sel.size }) + ' ' : T('Tryk på sider for at vælge dem. Træk i ⠿ for at flytte en side.') + ' ') +
      (n ? T('⚠ {n} mulig(e) dublet(ter).', { n }) : ''));
  }
  function updateButtons() {
    $('#sortMove').disabled = !sel.size; $('#sortDel').disabled = !sel.size; $('#sortNone').hidden = !sel.size;
    $('#sortDel').textContent = sel.size ? T('✕ Slet valgte ({n})', { n: sel.size }) : T('✕ Slet valgte');
    $('#sortMove').textContent = T(placing ? 'Annuller flyt' : '↪ Flyt valgte');
    $('#sortReverse').textContent = T(sel.size > 1 ? '⇅ Vend de valgte' : '⇅ Vend rækkefølge');
    $('#sortGrid').classList.toggle('placing', placing);
    defaultInfo();
  }

  function computeDups() {
    dups = MonaBatch.findDuplicates(order.map(p => ({ text: p.text, sig: (cache.get(p.id) || {}).sig })));
  }

  function render() {
    const grid = $('#sortGrid'), top = grid.scrollTop; grid.innerHTML = '';
    computeDups();
    order.forEach((p, i) => {
      const li = document.createElement('li'); li.className = 'tile' + (sel.has(p.id) ? ' sel' : ''); li.dataset.i = i;
      const img = document.createElement('img'); img.alt = T('Side {n}', { n: i + 1 });
      const m = cache.get(p.id); if (m) img.src = m.url; else mini(p).then(m => { img.src = m.url; }).catch(console.warn);
      const num = document.createElement('span'); num.className = 'tnum'; num.textContent = i + 1;
      const grip = document.createElement('button'); grip.className = 'grip'; grip.textContent = '⠿'; grip.title = T('Træk for at flytte'); grip.type = 'button';
      const flag = document.createElement('span'); flag.className = 'tflag';
      const pn = p.ocrDone ? MonaBatch.pageNumber(p.text) : null;
      if (dups[i]) { flag.textContent = T('⚠ ligner forrige'); flag.classList.add('warn'); }
      else if (pn != null) flag.textContent = T('s. {n}', { n: pn });
      else if (p.chapter) flag.textContent = T('kapitelstart');
      li.append(img, num, grip, flag);
      li.onclick = e => { if (e.target === grip) return; tap(i); };
      grip.onpointerdown = e => startDrag(e, i, li);
      grid.appendChild(li);
    });
    if (placing) {
      const end = document.createElement('li'); end.className = 'tile endSlot'; end.textContent = T('Til sidst');
      end.onclick = () => placeBefore(order.length); grid.appendChild(end);
    }
    grid.scrollTop = top; updateButtons();
  }

  function tap(i) {
    const id = order[i].id;
    if (placing) { if (!sel.has(id)) placeBefore(i); return; }
    sel.has(id) ? sel.delete(id) : sel.add(id); render();
  }
  function selIdx() { return order.map((p, i) => sel.has(p.id) ? i : -1).filter(i => i >= 0); }
  async function commit(newOrder, msg) {
    order = newOrder; await MonaApp.setOrder(order.slice()); render(); if (msg) info(msg);
  }
  function placeBefore(i) {
    placing = false; const n = sel.size;
    commit(MonaBatch.moveItems(order, selIdx(), i), T('{n} side(r) flyttet.', { n })); sel.clear(); render();
  }

  // ---------- Træk og slip ----------
  function startDrag(e, i, li) {
    e.preventDefault(); e.stopPropagation();
    const grip = e.currentTarget, grid = $('#sortGrid');
    const moving = sel.has(order[i].id) ? selIdx() : [i];
    const ghost = li.querySelector('img').cloneNode(); ghost.className = 'ghost'; document.body.appendChild(ghost);
    moving.forEach(j => grid.children[j].classList.add('dragging'));
    let target = null, scrollV = 0, lastY = e.clientY;
    grip.setPointerCapture(e.pointerId);
    const clear = () => grid.querySelectorAll('.dropBefore,.dropAfter').forEach(x => x.classList.remove('dropBefore', 'dropAfter'));
    const move = ev => {
      ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; lastY = ev.clientY;
      const r = grid.getBoundingClientRect(), edge = 60;
      scrollV = ev.clientY < r.top + edge ? -12 : ev.clientY > r.bottom - edge ? 12 : 0;
      clear(); target = null;
      const el = document.elementFromPoint(ev.clientX, ev.clientY), t = el && el.closest('.tile');
      if (!t || t.dataset.i == null) return;
      const ti = +t.dataset.i, tr = t.getBoundingClientRect(), after = ev.clientX > tr.left + tr.width / 2;
      t.classList.add(after ? 'dropAfter' : 'dropBefore'); target = ti + (after ? 1 : 0);
    };
    const tick = setInterval(() => { if (scrollV) { grid.scrollTop += scrollV; move({ clientX: parseFloat(ghost.style.left), clientY: lastY }); } }, 16);
    move(e);
    const end = ev => {
      clearInterval(tick); grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
      ghost.remove(); clear();
      if (ev.type === 'pointerup' && target != null) {
        const before = target, n = moving.length;
        commit(MonaBatch.moveItems(order, moving, before), n > 1 ? T('{n} sider flyttet.', { n }) : T('Side flyttet.'));
      } else render();
    };
    grip.onpointermove = move; grip.onpointerup = grip.onpointercancel = end;
  }

  // ---------- Knapper ----------
  function open() {
    order = MonaApp.pages.slice(); sel.clear(); placing = false;
    $('#sortModal').hidden = false; document.body.style.overflow = 'hidden'; render();
    // Lav miniaturer/fingeraftryk i baggrunden, og opdater dubletter når de er klar
    (async () => { for (const p of order) await mini(p).catch(() => {}); if (!$('#sortModal').hidden) render(); })();
  }
  function close() { $('#sortModal').hidden = true; document.body.style.overflow = ''; placing = false; sel.clear(); }

  $('#sortBtn').onclick = open;
  $('#sortDone').onclick = close;
  $('#sortNone').onclick = () => { sel.clear(); placing = false; render(); };
  $('#sortMove').onclick = () => { placing = !placing && sel.size > 0; render(); };
  $('#sortReverse').onclick = () => {
    const idx = selIdx();
    if (idx.length > 1) { const rev = idx.map(i => order[i]).reverse(), o = order.slice(); idx.forEach((i, k) => { o[i] = rev[k]; }); commit(o, T('{n} sider vendt.', { n: idx.length })); }
    else commit(order.slice().reverse(), T('Rækkefølgen er vendt.'));
  };
  $('#sortNum').onclick = () => {
    const done = order.filter(p => p.ocrDone).length;
    if (!done) { info(T('Kør tekstgenkendelse først (trin 3). Så kan sidetallene læses.')); return; }
    const r = MonaBatch.sortByPageNumber(order.map(p => p.ocrDone ? p.text : ''));
    if (r.numbered < 2) { info(T('Fandt for få sidetal til at sortere efter.')); return; }
    const unchanged = r.order.every((j, i) => j === i);
    commit(r.order.map(j => order[j]),
      (unchanged ? T('Siderne stod allerede i rigtig rækkefølge.') + ' ' : T('Sorteret efter {n} sidetal.', { n: r.numbered }) + ' ') +
      (r.missing.length ? T('Mangler måske side {s}.', { s: r.missing.slice(0, 12).join(', ') + (r.missing.length > 12 ? '…' : '') }) : ''));
  };
  $('#sortDups').onclick = () => {
    computeDups(); sel.clear(); order.forEach((p, i) => { if (dups[i]) sel.add(p.id); });
    render(); if (!sel.size) info(T('Fandt ingen dubletter.'));
  };
  $('#sortDel').onclick = async () => {
    if (!sel.size || !confirm(T('Slet {n} side(r)?', { n: sel.size }))) return;
    const ids = [...sel]; sel.clear(); placing = false;
    await MonaApp.remove(ids); order = MonaApp.pages.slice();
    ids.forEach(id => { const m = cache.get(id); if (m) URL.revokeObjectURL(m.url); cache.delete(id); });
    render(); info(T('{n} side(r) slettet.', { n: ids.length }));
  };
})();
