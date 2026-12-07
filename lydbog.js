// Mona – lydbog med ét tryk: genkend sider -> byg e-bog -> indtal lydbog.
// Lydbogen laves af det første værktøj, der findes:
//   1. Android-appen (MonaLydbog-broen): telefonens egen tekst-til-tale, gemmes i Overførsler.
//   2. Lydbog-serveren på pc'en (python -m mona_lydbog --server): MP3 + M4B med Microsofts stemmer.
'use strict';
(function () {
  const $ = s => document.querySelector(s);
  const PC_PORT = 8765;
  let mode = null;   // {kind: 'android'} | {kind: 'pc', base, local} | null
  let running = false, cancelled = false, currentJob = null;

  // Teksterne oversættes her (T), så faste beskeder kan skrives direkte.
  const setWhere = t => { $('#lbWhere').textContent = T(t); };
  const lbStatus = t => { $('#lbStatus').textContent = T(t); };
  // Beskeder fra lydbog-serveren på pc'en er på dansk; oversæt de kendte mønstre.
  const SERVER_MSG = [
    [/^Indtaler (\d+) kapitel\/kapitler med (.+)…$/, 'Indtaler {1} kapitel/kapitler med {2}…'],
    [/^Indtaler… (\d+) af (\d+) bidder$/, 'Indtaler… {1} af {2} bidder'],
    [/^Kapitel (\d+)\/(\d+): (.*) \((\d+) bidder\)$/, 'Kapitel {1}/{2}: {3} ({4} bidder)'],
    [/^Færdig: (.*)$/, 'Færdig: {1}'],
    [/^Fejl: (.*)$/, 'Fejl: {1}'],
  ];
  function serverMsg(m) {
    if (!m) return '';
    for (const [re, key] of SERVER_MSG) {
      const x = String(m).match(re);
      if (x) return T(key, Object.fromEntries(x.slice(1).map((v, i) => [i + 1, v])));
    }
    return T(m);
  }
  function progress(v) { const p = $('#lbProgress'); p.hidden = v == null; if (v != null) p.value = v; }

  // ---------- Find værktøjet ----------
  async function probe(base) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 1500);
    try {
      const r = await fetch(base + '/api/status', { signal: ctl.signal, cache: 'no-store' });
      const j = await r.json();
      return j && j.app === 'mona-lydbog' ? j : null;
    } catch (e) { return null; } finally { clearTimeout(timer); }
  }
  function androidInfo() {
    if (!window.MonaLydbog || !MonaLydbog.info) return null;
    try { return JSON.parse(MonaLydbog.info()); } catch (e) { return null; }
  }
  // auto=true ved sideindlæsning: spørg kun pc'en, hvis den er fundet før (undgår browserens
  // "lokalt netværk"-spørgsmål for folk der ikke har værktøjet).
  async function detect(auto) {
    const a = androidInfo();
    if (a) {
      mode = { kind: 'android', info: a };
      if (!a.klar) { setWhere('Gør telefonens stemme klar…'); setTimeout(() => detect(true), 1000); return mode; }
      if (a.fejl) setWhere('⚠ ' + a.fejl);
      else setWhere(T(a.dansk ? '✓ Lydbogen laves på telefonen med dansk stemme{m}. Filerne gemmes i Overførsler › Mona.' : '✓ Lydbogen laves på telefonen med telefonens stemme{m}. Filerne gemmes i Overførsler › Mona.', { m: a.motor ? ' (' + a.motor + ')' : '' }));
      $('#lbVoice').closest('label').hidden = !(a.stemmer > 1);
      return mode;
    }
    const bases = [];
    if (/^https?:$/.test(location.protocol) && !/github\.io$/.test(location.hostname)) bases.push(''); // serveren serverer selv scanneren
    if (!auto || localStorage.getItem('mona-pc-lydbog')) bases.push('http://127.0.0.1:' + PC_PORT);
    for (const base of bases) {
      const st = await probe(base);
      if (st) {
        if (base) localStorage.setItem('mona-pc-lydbog', '1');
        mode = { kind: 'pc', base, local: !!st.lokal, folder: st.mappe };
        setWhere(st.lokal ? T('✓ Lydbog-værktøjet på pc\'en er klar. Lydbøger gemmes i {m}.', { m: st.mappe })
                          : '✓ Forbundet til lydbog-værktøjet på pc\'en. Filerne hentes til denne enhed, når de er færdige.');
        if (!st.ffmpeg) setWhere('⚠ Lydbog-værktøjet mangler ffmpeg. Installer det på pc\'en med:  winget install Gyan.FFmpeg');
        return mode;
      }
    }
    mode = null;
    if (auto && !bases.length) { setWhere('Tryk "Lav lydbog". Så finder scanneren selv telefonens stemme eller lydbog-værktøjet på din pc.'); return null; }
    setWhere('Lydbog-værktøjet blev ikke fundet. Du kan stadig gemme e-bogen. Se "Sådan får du lydbog-værktøjet" herunder.');
    return null;
  }

  // ---------- Ét tryk ----------
  async function go() {
    if (running) return;
    if (!MonaApp.pageCount()) { alert(T('Scan eller vælg nogle sider først.')); return; }
    await detect();
    if (!mode) { $('#lbHelp').open = true; $('#lbHelp').scrollIntoView({ behavior: 'smooth' }); return; }
    running = true; cancelled = false; $('#lbGo').disabled = true; $('#lbStop').hidden = false; $('#lbResult').innerHTML = '';
    try {
      if (MonaApp.needsOcr()) {
        lbStatus('Genkender tekst på nye sider…');
        const ok = await MonaApp.runOcr(false);
        $('#lbGo').disabled = true; $('#lbStop').disabled = false; // runOcr slår alle knapper til igen
        if (!ok || cancelled) { lbStatus(cancelled ? 'Stoppet.' : 'Tekstgenkendelsen fejlede. Se fejlen under punkt 3.'); return; }
      }
      lbStatus('Bygger e-bogen…');
      const book = await MonaApp.buildEpub();
      if (!book) { lbStatus('Der er ingen tekst at læse op. Tjek teksten under siderne.'); return; }
      if ($('#lbSaveEpub').checked) MonaApp.download(book.blob, MonaApp.fileName('.epub'));
      if (mode.kind === 'android') await viaAndroid(book);
      else await viaPc(book);
    } catch (e) {
      console.error(e); lbStatus(T('Fejl:') + ' ' + (e.message || e)); progress(null);
    } finally {
      running = false; $('#lbGo').disabled = false; $('#lbStop').hidden = true;
    }
  }

  // ---------- Pc-serveren ----------
  async function viaPc(book) {
    const q = new URLSearchParams({ navn: MonaApp.title() || T('bog'), koen: $('#lbVoice').value, tempo: $('#lbSpeed').value });
    if ($('#lbTest').checked) q.set('kapitler', '1');
    lbStatus('Sender e-bogen til lydbog-værktøjet…'); progress(0);
    let r;
    try {
      r = await fetch(mode.base + '/api/lydbog?' + q, { method: 'POST', body: book.blob, headers: { 'Content-Type': 'application/epub+zip' } });
    } catch (e) { throw new Error(T('Kunne ikke nå lydbog-værktøjet på pc\'en. Kører vinduet stadig?')); }
    const start = await r.json();
    if (!r.ok) throw new Error(serverMsg(start.fejl) || ('HTTP ' + r.status));
    currentJob = start.id;
    let job;
    while (true) {
      await new Promise(res => setTimeout(res, 1000));
      job = await (await fetch(`${mode.base}/api/job/${start.id}`, { cache: 'no-store' })).json();
      progress(job.pct || 0); lbStatus(serverMsg(job.besked));
      if (job.tilstand === 'færdig' || job.tilstand === 'fejl') break;
      if (cancelled) { lbStatus(T('Lydbogen bliver færdig på pc\'en i baggrunden. Du finder den i {m}', { m: job.mappe })); progress(null); return; }
    }
    currentJob = null; progress(null);
    if (job.tilstand === 'fejl') throw new Error(serverMsg(job.fejl) || T('ukendt fejl'));
    const res = $('#lbResult');
    job.filer.forEach(f => {
      const b = document.createElement('button'); b.className = 'btn';
      b.textContent = T(f.navn.endsWith('.zip') ? '⬇ MP3-filer (zip)' : '⬇ Lydbog (M4B)') + ` ${(f.bytes / 1048576).toFixed(1)} MB`;
      b.onclick = () => fetchDownload(mode.base + f.url, f.navn, b);
      res.appendChild(b);
    });
    if (mode.local) {
      const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = T('📂 Åbn mappen');
      b.onclick = () => fetch(`${mode.base}/api/job/${job.id}/aabn`, { method: 'POST' });
      res.prepend(b);
      lbStatus(T('🎧 Lydbogen er færdig og ligger i {m}', { m: job.mappe }));
      fetch(`${mode.base}/api/job/${job.id}/aabn`, { method: 'POST' }).catch(() => {});
    } else {
      lbStatus('🎧 Lydbogen er færdig. Henter den til denne enhed…');
      const m4b = job.filer.find(f => f.navn.endsWith('.m4b')) || job.filer[0];
      if (m4b) await fetchDownload(mode.base + m4b.url, m4b.navn);
      lbStatus(T('🎧 Lydbogen er hentet. Den ligger også på pc\'en i {m}', { m: job.mappe }));
    }
  }
  async function fetchDownload(url, name, btn) {
    if (btn) btn.disabled = true;
    try { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); MonaApp.download(await r.blob(), name); }
    catch (e) { alert(T('Kunne ikke hente filen:') + ' ' + e.message); }
    finally { if (btn) btn.disabled = false; }
  }

  // ---------- Android-appen ----------
  function viaAndroid(book) {
    let chapters = book.chapters.map(c => ({ title: c.title, text: c.paragraphs.join('\n\n') })).filter(c => c.text.trim());
    if ($('#lbTest').checked) chapters = chapters.slice(0, 1);
    const payload = { title: MonaApp.title() || T('Bog'), author: MonaApp.author(), lang: MonaApp.bookLang(),
      gender: $('#lbVoice').value, rate: parseFloat($('#lbSpeed').value), chapters };
    return new Promise((resolve, reject) => {
      window.MonaLydbogCB = ev => {
        if (ev.type === 'progress') { progress(ev.pct); lbStatus(ev.besked); }
        else if (ev.type === 'done') {
          progress(null); window.MonaLydbogCB = null;
          lbStatus(T('🎧 Lydbogen er færdig: {n} lydfil(er) i {m}. Åbn dem i appen Filer eller en lydbogsafspiller.', { n: ev.filer.length, m: ev.mappe }));
          resolve();
        } else if (ev.type === 'error') { progress(null); window.MonaLydbogCB = null; reject(new Error(ev.besked)); }
        else if (ev.type === 'stopped') { progress(null); window.MonaLydbogCB = null; lbStatus('Stoppet.'); resolve(); }
      };
      lbStatus('Starter telefonens stemme…'); progress(0);
      const err = MonaLydbog.start(JSON.stringify(payload));
      if (err) { window.MonaLydbogCB = null; reject(new Error(err)); }
    });
  }

  function stop() {
    cancelled = true;
    if (mode && mode.kind === 'android' && window.MonaLydbog) MonaLydbog.stop();
  }

  $('#lbGo').onclick = () => go();
  $('#lbStop').onclick = stop;
  detect(true);
  window.addEventListener('focus', () => { if (!running && (!mode || mode.kind === 'pc')) detect(true); });
})();
