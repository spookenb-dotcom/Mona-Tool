# Mona Tool – bogscanner (version 0.1)

Fotografér bogsider, få teksten genkendt (OCR, også dansk) og gem bogen som EPUB e-bog med titel og kapitler.

## Sådan bruger du den
1. **Bogen:** skriv titel og forfatter, og vælg sprog (dansk er valgt).
2. **Sider:** tryk *Scan sider* på mobilen. Læg siden inden for boksen. Boksen bliver grøn, når lyset er godt og telefonen holdes stille, og gul med et råd, hvis det er for mørkt. Efter hvert billede finder appen selv sidens hjørner. Ret dem ved at trække i prikkerne, og tryk *Brug*. Kameraet er klar til næste side. På pc: *Vælg billeder*. Billeder sorteres efter filnavn, så `side01.jpg, side02.jpg …` kommer i rigtig rækkefølge. Ret rækkefølgen med ↑ ↓.
3. Sæt flueben ved **Nyt kapitel starter her** på den side, hvor et kapitel begynder. Lader du titelfeltet stå tomt, bruges sidens overskrift.
4. **Genkend tekst.** Første gang hentes dansk sprogdata (ca. 2 MB), derefter virker det uden net.
5. Læs teksten igennem og ret fejl direkte i tekstfelterne. En tom linje betyder nyt afsnit.
6. **Lav e-bog (EPUB).** Filen downloades og kan åbnes i fx Apple Bøger, Google Play Bøger, Calibre, Kobo eller sendes til Kindle.

Alt arbejde gemmes automatisk i browseren på enheden, så du kan lukke og fortsætte senere. Billederne forlader aldrig din enhed.

## Læs og lyt (indbygget læser og afspiller)
Tryk **📚 Læs og lyt** øverst, eller **📖 Åbn i læseren** efter scanningen. Så skal du ikke bruge andre apps.
- **Bibliotek:** Tilføj e-bøger (EPUB) og lydbøger (MP3-filer, ét kapitel pr. fil, eller én M4B med kapitler). Lydbogen kobles selv til e-bogen med samme titel. Du kan også trykke *➕ Lyd* ved en bog.
- **Læser:** Indholdsfortegnelse (☰), tekststørrelse, lys/sepia/mørk og skrifttype (Aa). Appen husker, hvor du er nået til.
- **Læs højt (🗣):** Enheden læser teksten op med sin egen stemme, også uden net. Mangler der en dansk stemme, står der hvordan du tilføjer en.
- **Lydbogsafspiller:** Afspil/pause, 15 sek. tilbage, 30 sek. frem, kapitler, tempo 0,75–2×, sove-timer. Virker fra låseskærmen. *Lyt herfra* starter lyden ved det kapitel, du læser, og teksten følger med, når lyden skifter kapitel.

Bøger og lydfiler gemmes kun på enheden (i browseren). Lydbøger fylder meget, så slet dem i biblioteket (🗑), når du er færdig.

## Start på Windows
Dobbeltklik på `index.html` (åbner i Edge/Chrome). Kræver internet første gang.

## Start på mobil
Mobilen skal hente appen fra en webadresse (https). Når den er lagt online, kan den føjes til hjemmeskærmen som en app.

## Filer
- `index.html`, `style.css` – brugerfladen
- `app.js` – sider, kamera, OCR (Tesseract.js) og lagring
- `epub.js` – tekstoprydning, afsnit/kapitler og EPUB-bygning
- `laeser.html`, `laeser.css`, `laeser.js` – læser og lydbogsafspiller
- `bibliotek.js` – bibliotek på enheden (bruges af både scanner og læser)
- `lydmeta.js` – læser titel, forside og kapitler fra MP3/M4B
- `sw.js`, `manifest.json`, `icons/` – gør det til en installerbar app, der virker offline

Skæve fotos rettes ud, og mørke eller ujævnt belyste sider gøres sort/hvide før genkendelse. Sider med lav sikkerhed markeres med ⚠, så du ved, hvilke du skal tage om. Knappen ✂️ ved hver side retter hjørner og drejer billedet bagefter.

## Konto og Premium (prototype)
Knappen øverst til højre åbner *Min konto*. Ved oprettelse vælger man emner, man kan lide, og én novelleserie gratis, og får anbefalinger. Gratis-udgaven bruger enhedens egen stemme og kan lave 3 e-bøger om måneden. Premium (pladsholder: 39 kr./md) giver AI-stemmer, ubegrænsede bøger, alle serier og synkronisering. Betalingen er en test, og kontoen ligger kun på enheden. Se `BETALING.md`.

## Kendte begrænsninger
- Meget buede sider tæt ved bogryggen kan stadig give fejl. Tryk bogen lidt fladt.
- Opslag (to sider i ét foto) deles ikke automatisk endnu.
- Fodnoter, billeder og kursiv kommer ikke med i e-bogen endnu.

## Novelleserier (Min konto)
Den første bog er skrevet: **Isens folk 1 – Afrejsen** (Danmark-ekspeditionen 1906, hede 0, 6 kapitler, ca. 5.000 ord).
- Vælg *Isens folk* som gratis serie under **Min konto**, og tryk *Læs bog 1*. Har du valgt en anden serie, kan du læse første kapitel gratis.
- Appen henter bogen (`serier/isens-folk/bog1.md`) og de 9 historiske billeder fra Wikimedia Commons, laver en EPUB på enheden og åbner den i læseren. Kræver internet første gang; derefter ligger bogen i biblioteket.
- Tryk 🗣 i læseren for at få bogen læst højt med enhedens stemme. Billedtekster og faktabokse læses også op.
- Nye bøger: læg en `bogN.md` og en `billeder.json` i `serier/<serie>/` og tilføj bogen under `boeger` i `katalog.js`. Formatet står i toppen af `serier.js`. Test: `node test/serier.test.js` (kræver jszip).
