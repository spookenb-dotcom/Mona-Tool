// Mona – bibliotek: e-bøger og lydbøger gemt i browserens IndexedDB på enheden.
// Bruges af både scanneren (scanner.html) og læseren (laeser.html).
'use strict';
(function (root) {
  // bog: {id, title, author, added, cover (Blob|null), epub (Blob|null),
  //       audio: [{name, title, blob}], audioChapters: [{title, track, start}] | null}
  // pos (egen tabel, så store filer ikke skrives om hele tiden): {spine, frac, chapter, time, rate}
  let dbp = null;
  function open() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open('mona-bibliotek', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('books', { keyPath: 'id' }); r.result.createObjectStore('pos'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode); const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  }
  const norm = s => (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9æøå]+/g, ' ').trim();
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const api = {
    norm,
    all: () => tx('books', 'readonly', s => s.getAll()).then(a => (a || []).sort((x, y) => (y.added || 0) - (x.added || 0))),
    get: id => tx('books', 'readonly', s => s.get(id)),
    put: b => tx('books', 'readwrite', s => s.put(b)),
    async remove(id) { await tx('books', 'readwrite', s => s.delete(id)); await tx('pos', 'readwrite', s => s.delete(id)); },
    getPos: id => tx('pos', 'readonly', s => s.get(id)).then(p => p || {}),
    // sidst: hvornår positionen sidst blev ændret ("Fortsæt med at læse" og synkronisering).
    // stille: ændringen kommer fra serveren og skal ikke sendes tilbage.
    async setPos(id, patch, { stille } = {}) {
      const p = Object.assign(await api.getPos(id), { sidst: Date.now() }, patch);
      await tx('pos', 'readwrite', s => s.put(p, id));
      if (!stille) root.dispatchEvent(new CustomEvent('mona-pos', { detail: { id } }));
      return p;
    },
    // Find bog med samme titel (bruges når scanner eller lydbog tilføjes til en eksisterende bog)
    async findByTitle(title) {
      const n = norm(title); if (!n) return null;
      return (await api.all()).find(b => norm(b.title) === n) || null;
    },
    // Gem en e-bog. Findes bogen allerede (samme titel), erstattes e-bogen og lyden beholdes.
    async saveEpub(info) {
      let b = await api.findByTitle(info.title);
      const fresh = !b;
      if (!b) b = { id: newId(), added: Date.now(), audio: [], audioChapters: null };
      Object.assign(b, { title: info.title || b.title || 'Uden titel', author: info.author || b.author || '',
        epub: info.epub, cover: info.cover || b.cover || null });
      await api.put(b);
      if (!fresh) await api.setPos(b.id, { spine: 0, frac: 0 });
      api.persist();
      return b;
    },
    newId,
    // Bed browseren om ikke at slette data, når pladsen bliver trang
    persist() { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignorer */ } }
  };
  root.MonaLib = api;
})(window);
