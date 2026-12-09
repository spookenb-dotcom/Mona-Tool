// MONA – synkronisering mellem enheder via kontoen (Supabase).
// Synkroniseres: hvor langt man er i hver seriebog (tabellen laesning) og læserens indstillinger + sprog
// (profiler.indstillinger). Egne scannede e-bøger og lydfiler bliver på enheden (de er for store).
// Kræver login. Emner og hede følger kun med, hvis brugeren har givet samtykke (se konto.js).
(function (root) {
  'use strict';
  const KUN_PLUS = false; // true: kun Mona Plus synkroniserer
  const S = () => root.MonaServer, L = () => root.MonaLib, KAT = () => root.MonaKatalog, SER = () => root.MonaSerier;
  let forbindelse = null; // Promise<{sb, uid}|null>
  let raekker = [];       // seneste rækker fra serveren, med lokalId
  const vent = ms => new Promise(r => setTimeout(r, ms));

  function maa() {
    if (!S() || !S().aktiv || !S().klient) return false;
    if (!KUN_PLUS) return true;
    const K = root.MonaKonto; return !!(K && K.erPremium(K.hent()));
  }
  function forbind() {
    if (!forbindelse) forbindelse = (async () => {
      if (!maa()) return null;
      const u = await S().bruger().catch(() => null); if (!u) return null;
      return { sb: await S().klient(), uid: u.id };
    })().catch(() => null);
    return forbindelse;
  }

  // Nøgle for en seriebog i biblioteket: '<serie>:<nr>' (+ ':smag' for smagsprøven). Ældre bøger findes via titlen.
  async function noegleFor(bog) {
    if (!bog) return null;
    if (!bog.serie && KAT() && SER()) {
      const n = L().norm(bog.title);
      for (const s of KAT().SERIER) for (const b of s.boeger || []) for (const smag of [false, true]) {
        if (L().norm(SER().bogTitel(s, b.nr, { meta: { titel: b.titel } }, smag)) === n) {
          Object.assign(bog, { serie: s.id, nr: b.nr, smag }); await L().put(bog);
        }
      }
    }
    return bog.serie ? `${bog.serie}:${bog.nr}${bog.smag ? ':smag' : ''}` : null;
  }
  const renPos = p => { const o = {}; ['spine', 'frac', 'pct', 'chapter', 'time', 'track'].forEach(k => { if (p[k] != null) o[k] = p[k]; }); return o; };

  // ---------- Send ----------
  const timere = {};
  function sendSenere(id) { clearTimeout(timere[id]); timere[id] = setTimeout(() => send(id), 1500); }
  async function send(id) {
    const f = await forbind(); if (!f) return;
    const bog = await L().get(id), noegle = await noegleFor(bog); if (!noegle) return;
    const pos = await L().getPos(id);
    const { error } = await f.sb.from('laesning').upsert({ bruger_id: f.uid, noegle, serie: bog.serie, nr: bog.nr, smagsproeve: !!bog.smag,
      pos: renPos(pos), opdateret: new Date(pos.sidst || Date.now()).toISOString() }, { onConflict: 'bruger_id,noegle' });
    if (error) console.warn('Synkronisering fejlede', error.message);
  }

  // ---------- Hent ----------
  let sidstHentet = 0;
  async function hent() {
    const f = await forbind(); if (!f) return [];
    sidsteUid = f.uid;
    const { data, error } = await f.sb.from('laesning').select('noegle, serie, nr, smagsproeve, pos, opdateret');
    if (error) { console.warn('Synkronisering fejlede', error.message); return raekker; }
    const lokale = {};
    for (const b of await L().all()) { const k = await noegleFor(b); if (k) lokale[k] = b; }
    for (const r of data || []) {
      const b = lokale[r.noegle], t = Date.parse(r.opdateret) || 0;
      r.lokalId = b ? b.id : null;
      if (b) {
        const p = await L().getPos(b.id);
        if (t > (p.sidst || 0) + 500) await L().setPos(b.id, Object.assign(renPos(r.pos || {}), { sidst: t }), { stille: true });
      }
    }
    raekker = data || [];
    // Bøger, der kun findes her på enheden (fx læst før synkronisering), sendes op.
    const fjerneNoegler = new Set(raekker.map(r => r.noegle));
    for (const [k, b] of Object.entries(lokale)) if (!fjerneNoegler.has(k) && (await L().getPos(b.id)).sidst) send(b.id);
    await indstillinger(f);
    sidstHentet = Date.now();
    root.dispatchEvent(new CustomEvent('mona-sync', { detail: raekker }));
    return raekker;
  }

  // ---------- Indstillinger (læser + sprog) ----------
  function lokalt() {
    let laeser = {}; try { laeser = JSON.parse(localStorage.getItem('mona-laeser') || '{}'); } catch (e) { /* */ }
    return { laeser, sprog: localStorage.getItem('mona-lang') || null };
  }
  // Ændrer man noget her på enheden (fx sprog), får det et nyt tidsstempel, så det vinder over en ældre version.
  function stempelLokalt() {
    const snap = JSON.stringify(lokalt()), gammel = localStorage.getItem('mona-indst-snap');
    // Første gang på en ny enhed: intet at sende, så kontoens indstillinger vinder.
    if (gammel == null) { localStorage.setItem('mona-indst-snap', snap); localStorage.setItem('mona-indst-t', '0'); return false; }
    if (snap !== gammel) { localStorage.setItem('mona-indst-snap', snap); localStorage.setItem('mona-indst-t', String(Date.now())); return true; }
    return false;
  }
  async function indstillinger(f) {
    stempelLokalt();
    const lokalT = +localStorage.getItem('mona-indst-t') || 0;
    const { data } = await f.sb.from('profiler').select('indstillinger').eq('id', f.uid).maybeSingle();
    const fjern = data && data.indstillinger;
    if (fjern && (fjern.t || 0) > lokalT) {
      const gammeltSprog = localStorage.getItem('mona-lang');
      if (fjern.laeser) localStorage.setItem('mona-laeser', JSON.stringify(fjern.laeser));
      if (fjern.sprog) localStorage.setItem('mona-lang', fjern.sprog);
      localStorage.setItem('mona-indst-snap', JSON.stringify(lokalt())); localStorage.setItem('mona-indst-t', String(fjern.t));
      root.dispatchEvent(new CustomEvent('mona-indstillinger'));
      if (fjern.sprog && fjern.sprog !== gammeltSprog && !document.getElementById('readView')?.offsetParent) location.reload();
    } else if (!fjern || lokalT > (fjern.t || 0)) {
      await f.sb.from('profiler').update({ indstillinger: Object.assign(lokalt(), { t: lokalT || Date.now() }) }).eq('id', f.uid);
    }
  }
  let indstTimer = null;
  function indstillingerAendret() {
    clearTimeout(indstTimer);
    indstTimer = setTimeout(async () => { if (stempelLokalt()) { const f = await forbind(); if (f) indstillinger(f); } }, 1200);
  }

  // Åbn en bog, som kun findes på kontoen: hent den (som fra hylden) og læg positionen ind.
  async function aabn(r, status) {
    const s = KAT().SERIER.find(x => x.id === r.serie); if (!s) throw new Error('Serien findes ikke');
    const id = await SER().aabn(s, r.nr, { smagsproeve: !!r.smagsproeve, status: status || (() => {}) });
    await L().setPos(id, Object.assign(renPos(r.pos || {}), { sidst: Date.parse(r.opdateret) || Date.now() }), { stille: true });
    r.lokalId = id; return id;
  }

  const klar = (async () => {
    if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r));
    await vent(0);
    return hent();
  })().catch(e => { console.warn(e); return []; });

  root.addEventListener('mona-pos', e => { if (e.detail && e.detail.id) sendSenere(e.detail.id); });
  root.addEventListener('mona-laeser-prefs', indstillingerAendret);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) Object.keys(timere).forEach(id => { clearTimeout(timere[id]); send(id); });
    else if (Date.now() - sidstHentet > 15000) hent();
  });
  // Login/logud: forbind igen, og hent med det samme, hvis det er en ny bruger.
  let sidsteUid = null;
  root.addEventListener('mona-konto', () => { forbindelse = null; forbind().then(f => { const u = f ? f.uid : null; if (u !== sidsteUid) { sidsteUid = u; if (u) hent(); } }); });

  root.MonaSync = {
    klar, hent, aabn, noegleFor, KUN_PLUS,
    aktiv: () => forbind().then(f => !!f),
    fjerne: () => raekker.filter(r => !r.lokalId && KAT() && KAT().SERIER.some(s => s.id === r.serie)),
    raekker: () => raekker,
  };
})(window);
