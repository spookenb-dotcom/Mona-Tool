// Lægger seriernes bøger op i Supabase Storage.
//   node supabase/boeger.mjs <kildemappe> [--upload]
// Uden --upload laves kun filerne i ud-boeger/ (til test). Med --upload sendes de til Supabase;
// det kræver SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY i miljøet (workflowet "Server: Supabase" sætter dem).
//   boeger/<serie>/bog<N>.md        hele bogen (privat, kun med adgang)
//   smagsproever/<serie>/bog<N>.md  kun første kapitel (offentlig)
import { readdirSync, readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/** Første kapitel: alt før den anden "## "-overskrift (forsiden/frontmatter kommer med). */
export function smagsproeve(md) {
  const linjer = md.replace(/\r\n?/g, '\n').split('\n');
  let kapitler = 0, iFrontmatter = linjer[0] === '---';
  for (let i = iFrontmatter ? 1 : 0; i < linjer.length; i++) {
    if (iFrontmatter) { if (linjer[i] === '---') iFrontmatter = false; continue; }
    if (/^##\s/.test(linjer[i]) && ++kapitler === 2) return linjer.slice(0, i).join('\n').trimEnd() + '\n';
  }
  return linjer.join('\n');
}

export function find(kilde) {
  const ud = [];
  for (const serie of readdirSync(kilde, { withFileTypes: true })) {
    if (!serie.isDirectory() || !/^[a-z0-9-]+$/.test(serie.name)) continue;
    for (const f of readdirSync(join(kilde, serie.name))) {
      if (/^bog\d+\.md$/.test(f)) ud.push({ sti: `${serie.name}/${f}`, md: readFileSync(join(kilde, serie.name, f), 'utf8') });
    }
  }
  return ud.sort((a, b) => a.sti.localeCompare(b.sti));
}

async function upload(bucket, sti, tekst) {
  const url = process.env.SUPABASE_URL, noegle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${url}/storage/v1/object/${bucket}/${sti}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${noegle}`, apikey: noegle, 'Content-Type': 'text/markdown; charset=utf-8',
      'x-upsert': 'true', 'Cache-Control': 'no-cache' },
    body: tekst,
  });
  if (!r.ok) throw new Error(`${bucket}/${sti}: ${r.status} ${await r.text()}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const kilde = process.argv[2], op = process.argv.includes('--upload');
  if (!kilde || !existsSync(kilde)) { console.error('Brug: node supabase/boeger.mjs <kildemappe> [--upload]'); process.exit(2); }
  if (op && !(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY mangler.'); process.exit(2);
  }
  const boeger = find(kilde);
  for (const { sti, md } of boeger) {
    const smag = smagsproeve(md);
    if (op) { await upload('boeger', sti, md); await upload('smagsproever', sti, smag); }
    else for (const [b, t] of [['boeger', md], ['smagsproever', smag]]) {
      mkdirSync(join('ud-boeger', b, sti, '..'), { recursive: true }); writeFileSync(join('ud-boeger', b, sti), t);
    }
    console.log(`${op ? 'Lagt op' : 'Lavet'}: ${sti} (${md.length} tegn, smagsprøve ${smag.length})`);
  }
  console.log(`${boeger.length} bøger.`);
}
