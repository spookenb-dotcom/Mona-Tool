// Mona Tool – læser titel, album, forfatter, nummer, forsidebillede og kapitler fra lydfiler.
// MP3: ID3v2-mærker. M4B/M4A: iTunes-mærker (ilst) og kapitler (Nero 'chpl', som ffmpeg skriver).
// Læser kun de bytes, der skal bruges, så store filer ikke lægges i hukommelsen.
'use strict';
(function (root) {
  const read = async (blob, a, b) => new DataView(await blob.slice(a, b).arrayBuffer());
  const latin1 = new TextDecoder('latin1'), utf8 = new TextDecoder('utf-8');

  function decodeText(bytes, enc) {
    let s;
    if (enc === 1 || enc === 2) { // UTF-16 med/uden BOM
      let le = enc === 1;
      if (bytes[0] === 0xff && bytes[1] === 0xfe) { le = true; bytes = bytes.subarray(2); }
      else if (bytes[0] === 0xfe && bytes[1] === 0xff) { le = false; bytes = bytes.subarray(2); }
      s = new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(bytes);
    } else s = (enc === 3 ? utf8 : latin1).decode(bytes);
    return s.replace(/\0[\s\S]*$/, '').trim();
  }
  // Find slut på en nul-termineret streng (1 eller 2 nul-bytes alt efter kodning)
  function zEnd(b, i, enc) {
    if (enc === 1 || enc === 2) { for (; i + 1 < b.length; i += 2) if (!b[i] && !b[i + 1]) return i; return b.length; }
    for (; i < b.length; i++) if (!b[i]) return i; return b.length;
  }
  function unsync(b) { // ID3 "unsynchronisation": FF 00 -> FF
    const out = []; for (let i = 0; i < b.length; i++) { out.push(b[i]); if (b[i] === 0xff && b[i + 1] === 0) i++; }
    return new Uint8Array(out);
  }

  async function id3(blob) {
    const h = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
    if (h[0] !== 0x49 || h[1] !== 0x44 || h[2] !== 0x33) return {};
    const ver = h[3], flags = h[5];
    const size = (h[6] & 127) << 21 | (h[7] & 127) << 14 | (h[8] & 127) << 7 | (h[9] & 127);
    let b = new Uint8Array(await blob.slice(10, 10 + size).arrayBuffer());
    if (flags & 0x80 && ver < 4) b = unsync(b);
    let i = 0;
    if (flags & 0x40) { // udvidet header springes over
      const n = ver >= 4 ? ((b[0] & 127) << 21 | (b[1] & 127) << 14 | (b[2] & 127) << 7 | (b[3] & 127)) : (b[0] << 24 | b[1] << 16 | b[2] << 8 | b[3]) + 4;
      i = n;
    }
    const out = {};
    const idLen = ver === 2 ? 3 : 4, hLen = ver === 2 ? 6 : 10;
    const map = { TIT2: 'title', TT2: 'title', TALB: 'album', TAL: 'album', TPE1: 'artist', TP1: 'artist', TRCK: 'track', TRK: 'track' };
    while (i + hLen <= b.length) {
      const id = latin1.decode(b.subarray(i, i + idLen));
      if (!/^[A-Z0-9]+$/.test(id)) break;
      let fs;
      if (ver === 2) fs = b[i + 3] << 16 | b[i + 4] << 8 | b[i + 5];
      else if (ver >= 4) fs = (b[i + 4] & 127) << 21 | (b[i + 5] & 127) << 14 | (b[i + 6] & 127) << 7 | (b[i + 7] & 127);
      else fs = (b[i + 4] << 24 | b[i + 5] << 16 | b[i + 6] << 8 | b[i + 7]) >>> 0;
      const f = b.subarray(i + hLen, i + hLen + fs);
      i += hLen + fs;
      if (!fs) continue;
      if (map[id]) out[map[id]] = decodeText(f.subarray(1), f[0]);
      else if ((id === 'APIC' || id === 'PIC') && !out.cover) {
        const enc = f[0]; let j, mime;
        if (id === 'PIC') { mime = 'image/' + latin1.decode(f.subarray(1, 4)).toLowerCase().replace('jpg', 'jpeg'); j = 4; }
        else { const e = zEnd(f, 1, 0); mime = latin1.decode(f.subarray(1, e)) || 'image/jpeg'; j = e + 1; }
        j += 1; // billedtype
        j = zEnd(f, j, enc) + (enc === 1 || enc === 2 ? 2 : 1); // beskrivelse
        if (!mime.includes('/')) mime = 'image/' + mime.toLowerCase();
        out.cover = new Blob([f.slice(j)], { type: mime });
      }
    }
    if (out.track) out.track = parseInt(out.track, 10) || undefined;
    return out;
  }

  // ---------- MP4 / M4B ----------
  async function boxes(blob, start, end) { // liste over bokse i et område
    const list = [];
    let p = start;
    while (p + 8 <= end) {
      const v = await read(blob, p, Math.min(p + 16, end));
      let size = v.getUint32(0); const type = String.fromCharCode(v.getUint8(4), v.getUint8(5), v.getUint8(6), v.getUint8(7));
      let hdr = 8;
      if (size === 1 && v.byteLength >= 16) { size = Number(v.getBigUint64(8)); hdr = 16; }
      else if (size === 0) size = end - p;
      if (size < hdr) break;
      list.push({ type, start: p, data: p + hdr, end: Math.min(p + size, end) });
      p += size;
    }
    return list;
  }
  const child = async (blob, box, type, skip) => (await boxes(blob, box.data + (skip || 0), box.end)).find(b => b.type === type);

  async function mp4(blob) {
    const top = await boxes(blob, 0, blob.size);
    const moov = top.find(b => b.type === 'moov');
    if (!moov) return {};
    const moovBytes = new Uint8Array(await blob.slice(moov.data, moov.end).arrayBuffer());
    const mb = new Blob([moovBytes]);
    const root = { data: 0, end: moovBytes.length };
    const out = {};
    // Varighed fra mvhd
    const mvhd = await child(mb, root, 'mvhd');
    if (mvhd) {
      const v = await read(mb, mvhd.data, mvhd.end); const ver = v.getUint8(0);
      const ts = ver ? v.getUint32(20) : v.getUint32(12);
      const dur = ver ? Number(v.getBigUint64(24)) : v.getUint32(16);
      if (ts) out.duration = dur / ts;
    }
    const udta = await child(mb, root, 'udta');
    if (udta) {
      const meta = await child(mb, udta, 'meta');
      const ilst = meta && await child(mb, meta, 'ilst', 4); // meta har 4 bytes version/flag
      if (ilst) {
        const keys = { '©nam': 'title', '©alb': 'album', '©ART': 'artist', 'aART': 'albumArtist' };
        for (const it of await boxes(mb, ilst.data, ilst.end)) {
          const d = await child(mb, it, 'data'); if (!d) continue;
          const bytes = moovBytes.subarray(d.data + 8, d.end);
          if (keys[it.type]) out[keys[it.type]] = utf8.decode(bytes).trim();
          else if (it.type === 'trkn' && bytes.length >= 4) out.track = bytes[2] << 8 | bytes[3];
          else if (it.type === 'covr' && !out.cover) {
            const typ = moovBytes[d.data + 3];
            out.cover = new Blob([bytes.slice()], { type: typ === 14 ? 'image/png' : 'image/jpeg' });
          }
        }
      }
      const chpl = await child(mb, udta, 'chpl');
      if (chpl) {
        const v = await read(mb, chpl.data, chpl.end); const ver = v.getUint8(0);
        let p = ver ? 9 : 5; // version+flag (+4 reserveret i v1), derefter antal
        const n = v.getUint8(p - 1);
        const chapters = [];
        for (let k = 0; k < n && p + 9 <= v.byteLength; k++) {
          const t = Number(v.getBigUint64(p)) / 1e7; const len = v.getUint8(p + 8);
          const title = utf8.decode(moovBytes.subarray(chpl.data + p + 9, chpl.data + p + 9 + len));
          chapters.push({ title, start: t }); p += 9 + len;
        }
        if (chapters.length) out.chapters = chapters;
      }
    }
    return out;
  }

  async function readMeta(file) {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const isMp4 = head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70; // 'ftyp'
    try { return isMp4 ? await mp4(file) : await id3(file); }
    catch (e) { console.warn('Kunne ikke læse mærker i', file.name, e); return {}; }
  }
  // Pæn titel ud fra filnavn: "03 - Kapitel tre.mp3" -> "Kapitel tre"
  function titleFromName(name) {
    return name.replace(/\.[^.]+$/, '').replace(/^\s*\d+\s*[-._)]*\s*/, '').replace(/_/g, ' ').trim() || name;
  }
  root.MonaAudioMeta = { readMeta, titleFromName };
})(typeof window !== 'undefined' ? window : globalThis);
