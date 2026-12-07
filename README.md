# Mona Tool – bogscanner (version 0.1)

Fotografér bogsider, få teksten genkendt (OCR, også dansk) og gem bogen som EPUB e-bog med titel og kapitler.

## Sådan bruger du den
1. **Bogen:** skriv titel og forfatter, og vælg sprog (dansk er valgt).
2. **Sider:** tryk *Scan sider* på mobilen. Læg siden inden for boksen. Boksen bliver grøn, når lyset er godt og telefonen holdes stille, og gul med et råd, hvis det er for mørkt. Efter hvert billede finder appen selv sidens hjørner. Ret dem ved at trække i prikkerne, og tryk *Brug*. Kameraet er klar til næste side. På pc: *Vælg billeder*. Billeder sorteres efter filnavn, så `side01.jpg, side02.jpg …` kommer i rigtig rækkefølge. Ret rækkefølgen med ↑ ↓.
3. Kapitler findes automatisk, når teksten genkendes (fx »Kapitel 3«, »III« eller en overskrift længere nede på siden). Tjek at fluebenet **Nyt kapitel starter her** sidder rigtigt, og ret titlen hvis den er forkert. Lader du titelfeltet stå tomt, bruges sidens overskrift.
4. **Genkend tekst.** Første gang hentes dansk sprogdata (ca. 2 MB), derefter virker det uden net.
5. Læs teksten igennem og ret fejl direkte i tekstfelterne. En tom linje betyder nyt afsnit. Sidetal og løbende sidehoveder (bogens titel eller kapitlets navn øverst på siden) fjernes automatisk, og der står under hver side, hvad der blev fjernet. Typiske danske læsefejl rettes også, fx »1å« → »lå«, »pa« → »på« og »een« → »øen«.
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
- `ocrtext.js`, `ordliste.js` – retter danske OCR-fejl, fjerner sidetal og sidehoveder og finder kapitler
- `test/ocrtext.test.js` – test (kør `node test/ocrtext.test.js`)
- `sw.js`, `manifest.json`, `icons/` – gør det til en installerbar app, der virker offline

Skæve fotos rettes ud, og mørke eller ujævnt belyste sider gøres sort/hvide før genkendelse. Sider med lav sikkerhed markeres med ⚠, så du ved, hvilke du skal tage om. Knappen ✂️ ved hver side retter hjørner og drejer billedet bagefter.

## Kendte begrænsninger
- Meget buede sider tæt ved bogryggen kan stadig give fejl. Tryk bogen lidt fladt.
- Opslag (to sider i ét foto) deles ikke automatisk endnu.
- Fodnoter, billeder og kursiv kommer ikke med i e-bogen endnu.
