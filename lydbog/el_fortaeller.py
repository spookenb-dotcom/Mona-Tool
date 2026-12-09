#!/usr/bin/env python3
"""Mona: indlæs en serie-bog som lydbog med ElevenLabs (et MP3 pr. kapitel).

    python el_fortaeller.py <serie> <bog-nr> <voice_id> <ud-mappe> --noegle <fil med API-nøgle> [--kilde <sti eller URL til bogN.md>] [--proeve]

Teksten hentes fra GitHub (main), med mindre --kilde er givet. Billedlinjer, kildelister og billedtekster
springes over; faktaboksene ("Historical Notes") læses op. Med --proeve laves kun teksterne (ingen kredit).
Nøglen læses fra filen og skrives aldrig ud. Filer, der allerede findes, springes over.
"""
import json, os, re, sys, time, urllib.request

MODEL = 'eleven_multilingual_v2'
INDST = {'stability': 0.5, 'similarity_boost': 0.75, 'style': 0.2}
MAKS = 9000  # tegn pr. kald (modellen tager op til 10.000)


def hent(kilde):
    if re.match(r'^https?://', kilde):
        with urllib.request.urlopen(kilde) as r: return r.read().decode('utf-8')
    with open(kilde, encoding='utf-8') as f: return f.read()


def ren(t):
    t = re.sub(r'\*\*(.+?)\*\*', r'\1', t)
    t = re.sub(r'\*(.+?)\*', r'\1', t)
    t = t.replace(' · ', ', ').replace('·', ',')
    return t.strip()


def kapitler(md):
    """[(nr, titel, tekst)]: indledning med titel, kapitlerne og efterordet (uden billed- og kildeafsnit)."""
    md = md.replace('\r\n', '\n')
    meta = {}
    if md.startswith('---\n'):
        hoved, md = md[4:].split('\n---\n', 1)
        for l in hoved.split('\n'):
            if ':' in l: k, v = l.split(':', 1); meta[k.strip()] = v.strip()
    dele = re.split(r'^## (.+)$', md, flags=re.M)
    ud = []
    for i in range(1, len(dele), 2):
        titel, krop = dele[i].strip(), dele[i + 1]
        afsnit = []
        for a in re.split(r'\n\s*\n', krop):
            a = a.strip()
            if not a or re.match(r'^!\[', a): continue
            if a.startswith('>'):
                a = '\n'.join(l.lstrip('>').strip() for l in a.split('\n')).strip()
                if not a: continue
            if titel.lower().startswith('afterword') and (a.startswith('**Sources') or a.startswith('**Kilder') or a.startswith('The pictures') or a.startswith('Billederne')):
                continue
            afsnit.append(ren(a))
        overskrift = re.sub(r'^Chapter (\d+)\.\s*', r'Chapter \1. ', titel)
        tekst = overskrift + '.\n\n' + '\n\n'.join(afsnit)
        if not ud:  # første kapitel: bogens titel først
            tekst = f"{meta.get('titel', '')}. {meta.get('undertitel', '').replace(' · ', ', ')}.\n\n" + tekst
        ud.append((len(ud) + 1, titel, tekst))
    return meta, ud


def stykker(tekst):
    if len(tekst) <= MAKS: return [tekst]
    ud, cur = [], ''
    for a in tekst.split('\n\n'):
        if len(cur) + len(a) + 2 > MAKS and cur: ud.append(cur); cur = a
        else: cur = (cur + '\n\n' + a) if cur else a
    if cur: ud.append(cur)
    return ud


def tale(noegle, voice, tekst, forrige=None, naeste=None):
    body = {'text': tekst, 'model_id': MODEL, 'voice_settings': INDST}
    if forrige: body['previous_text'] = forrige[-600:]
    if naeste: body['next_text'] = naeste[:600]
    req = urllib.request.Request(f'https://api.elevenlabs.io/v1/text-to-speech/{voice}?output_format=mp3_44100_128',
                                 data=json.dumps(body).encode(), headers={'xi-api-key': noegle, 'Content-Type': 'application/json', 'Accept': 'audio/mpeg'})
    for forsoeg in range(4):
        try:
            with urllib.request.urlopen(req, timeout=300) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and forsoeg < 3: time.sleep(5 * (forsoeg + 1)); continue
            raise RuntimeError(f'ElevenLabs {e.code}: {e.read()[:300]!r}')


def main(a):
    if len(a) < 4: print(__doc__); sys.exit(2)
    serie, nr, voice, ud = a[0], int(a[1]), a[2], a[3]
    kilde = a[a.index('--kilde') + 1] if '--kilde' in a else f'https://raw.githubusercontent.com/spookenb-dotcom/Mona-Tool/main/serier/{serie}/bog{nr}.md'
    meta, kap = kapitler(hent(kilde))
    os.makedirs(ud, exist_ok=True)
    noegle = None
    if '--proeve' not in a:
        with open(a[a.index('--noegle') + 1], encoding='utf-8') as f: noegle = f.read().strip()
    liste, tegn = [], 0
    for n, titel, tekst in kap:
        navn = f'{n:02d}.mp3'
        sti = os.path.join(ud, navn)
        with open(os.path.join(ud, f'{n:02d}.txt'), 'w', encoding='utf-8') as f: f.write(tekst)
        liste.append({'fil': navn, 'titel': titel, 'tegn': len(tekst)}); tegn += len(tekst)
        if noegle is None or (os.path.exists(sti) and os.path.getsize(sti) > 1000): continue
        dele = stykker(tekst); lyd = b''
        for i, d in enumerate(dele):
            lyd += tale(noegle, voice, d, dele[i - 1] if i else None, dele[i + 1] if i + 1 < len(dele) else None)
        with open(sti, 'wb') as f: f.write(lyd)
        print('lavet', sti, len(tekst), 'tegn', flush=True)
    with open(os.path.join(ud, 'kapitler.json'), 'w', encoding='utf-8') as f:
        json.dump({'serie': serie, 'bog': nr, 'titel': meta.get('titel'), 'voice_id': voice, 'model': MODEL, 'kapitler': liste, 'tegn': tegn}, f, ensure_ascii=False, indent=1)
    print(f'{len(kap)} kapitler, {tegn} tegn i alt')


if __name__ == '__main__':
    main(sys.argv[1:])
