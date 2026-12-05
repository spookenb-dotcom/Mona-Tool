# Mona Tool – bogscanner (version 0.1)

Fotografér bogsider, få teksten genkendt (OCR, også dansk) og gem bogen som EPUB e-bog med titel og kapitler.

## Sådan bruger du den
1. **Bogen:** skriv titel og forfatter, og vælg sprog (dansk er valgt).
2. **Sider:** tryk *Tag foto* (mobil) eller *Vælg billeder* (pc). Billeder sorteres efter filnavn, så `side01.jpg, side02.jpg …` kommer i rigtig rækkefølge. Ret rækkefølgen med ↑ ↓.
3. Sæt flueben ved **Nyt kapitel starter her** på den side, hvor et kapitel begynder. Lader du titelfeltet stå tomt, bruges sidens overskrift.
4. **Genkend tekst.** Første gang hentes dansk sprogdata (ca. 2 MB), derefter virker det uden net.
5. Læs teksten igennem og ret fejl direkte i tekstfelterne. En tom linje betyder nyt afsnit.
6. **Lav e-bog (EPUB).** Filen downloades og kan åbnes i fx Apple Bøger, Google Play Bøger, Calibre, Kobo eller sendes til Kindle.

Alt arbejde gemmes automatisk i browseren på enheden, så du kan lukke og fortsætte senere. Billederne forlader aldrig din enhed.

## Start på Windows
Dobbeltklik på `index.html` (åbner i Edge/Chrome). Kræver internet første gang.

## Start på mobil
Mobilen skal hente appen fra en webadresse (https). Når den er lagt online, kan den føjes til hjemmeskærmen som en app.

## Filer
- `index.html`, `style.css` – brugerfladen
- `app.js` – sider, kamera, OCR (Tesseract.js) og lagring
- `epub.js` – tekstoprydning, afsnit/kapitler og EPUB-bygning
- `sw.js`, `manifest.json`, `icons/` – gør det til en installerbar app, der virker offline

## Kendte begrænsninger
- Skæve eller buede fotos giver dårligere tekst. Fotografér lige ovenfra i godt lys.
- Opslag (to sider i ét foto) deles ikke automatisk endnu.
- Fodnoter, billeder og kursiv kommer ikke med i e-bogen endnu.
