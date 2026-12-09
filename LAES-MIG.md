# Mona – bogscanner (version 0.1)

Fotografér bogsider, få teksten genkendt (OCR, også dansk) og gem bogen som EPUB e-bog med titel og kapitler.

## Sådan bruger du den
1. **Bogen:** skriv titel og forfatter, og vælg sprog (dansk er valgt).
2. **Sider:** tryk *Scan sider* på mobilen. Læg siden inden for boksen. Boksen bliver grøn, når lyset er godt og telefonen holdes stille, og gul med et råd, hvis det er for mørkt. Efter hvert billede finder appen selv sidens hjørner. Ret dem ved at trække i prikkerne, og tryk *Brug*. Kameraet er klar til næste side. På pc: *Vælg billeder*. Billeder sorteres efter filnavn, så `side01.jpg, side02.jpg …` kommer i rigtig rækkefølge. Ret rækkefølgen med ↑ ↓.
   **Hurtig-scan hele bogen:** Læg bogen fladt, hold telefonen over den (eller læg den på et stativ), og vend bare siderne. Appen ser selv, når en side er vendt og ligger stille, og tager billedet (bip og vibration). Der kommer ikke hjørne-redigering efter hvert billede, så det går hurtigt. *↶ Fortryd* fjerner sidste billede, og *⚡ Auto* slår automatikken til og fra undervejs. Udløserknappen virker stadig, hvis du vil tage et billede selv.
   **Sortér sider:** Når der er mindst to sider, åbner *🔀 Sortér sider* et overblik med miniaturer. Tryk for at vælge sider, træk i ⠿ for at flytte en side, *Flyt valgte* flytter flere på én gang, og *Vend rækkefølge* vender alle eller de valgte. Efter tekstgenkendelse kan *Efter sidetal* sortere bogen efter de trykte sidetal og fortælle hvilke sider, der mangler, og *Vælg dubletter* finder sider, der er taget to gange.
3. Sæt flueben ved **Nyt kapitel starter her** på den side, hvor et kapitel begynder. Lader du titelfeltet stå tomt, bruges sidens overskrift.
4. **Genkend tekst.** Første gang hentes dansk sprogdata (ca. 2 MB), derefter virker det uden net.
5. Læs teksten igennem og ret fejl direkte i tekstfelterne. En tom linje betyder nyt afsnit.
6. **Lav e-bog (EPUB).** Filen downloades og kan åbnes i fx Apple Bøger, Google Play Bøger, Calibre, Kobo eller sendes til Kindle.

7. **Lav lydbog.** Ét tryk under punkt 5: sider der mangler, bliver genkendt, e-bogen bygges (og gemmes, hvis fluebenet er sat), og lydbogen indtales. Vælg kvinde- eller mandestemme og tempo. *Kun første kapitel* giver en hurtig prøve.

Alt arbejde gemmes automatisk i browseren på enheden, så du kan lukke og fortsætte senere. Billederne forlader aldrig din enhed.

## Lydbog: hvor bliver den lavet?
Scanneren finder selv det første værktøj, der er til rådighed:
- **Android-appen** (APK): telefonens egen tekst-til-tale indtaler bogen, også uden internet. Hvert kapitel gemmes som `.m4a` i *Overførsler › Mona › <titel> - lydbog*. Mangler der en dansk stemme, så installér *Talegenkendelse og -syntese fra Google* og hent dansk under *Indstillinger › Tekst-til-tale*.
- **Windows-pc:** dobbeltklik på `lydbog/lav_lydbog.bat`. Det starter lydbog-værktøjet og åbner scanneren på `http://localhost:8765`. Lydbogen laves med Microsofts gratis danske stemmer (Christel eller Jeppe) som én M4B med kapitler plus en MP3 pr. kapitel i *Dokumenter › Mona › Lydbøger*. Bruger du scanneren på GitHub Pages i stedet, finder den også værktøjet, så længe vinduet er åbent (tryk *Tillad*, hvis browseren spørger om adgang til lokalt netværk).
- **iPhone eller anden mobil:** start værktøjet på pc'en med `python -m mona_lydbog --server --lan` og åbn den adresse, det viser, på mobilen (samme wifi). Lydbogen laves på pc'en og hentes til mobilen.

## Læs og lyt (indbygget læser og afspiller)
Tryk **📚 Læs og lyt** øverst, eller **📖 Åbn i læseren** efter scanningen. Så skal du ikke bruge andre apps.
- **Bibliotek:** Tilføj e-bøger (EPUB) og lydbøger (MP3-filer, ét kapitel pr. fil, eller én M4B med kapitler). Lydbogen kobles selv til e-bogen med samme titel. Du kan også trykke *➕ Lyd* ved en bog.
- **Læser:** Indholdsfortegnelse (☰), tekststørrelse, lys/sepia/mørk og skrifttype (Aa). Appen husker, hvor du er nået til.
- **Læs højt (🗣):** Enheden læser teksten op med sin egen stemme, også uden net. Mangler der en dansk stemme, står der hvordan du tilføjer en.
- **Lydbogsafspiller:** Afspil/pause, 15 sek. tilbage, 30 sek. frem, kapitler, tempo 0,75–2×, sove-timer. Virker fra låseskærmen. *Lyt herfra* starter lyden ved det kapitel, du læser, og teksten følger med, når lyden skifter kapitel.

Bøger og lydfiler gemmes kun på enheden (i browseren). Lydbøger fylder meget, så slet dem i biblioteket (🗑), når du er færdig.

## Start på Windows
Hent **Mona-Setup.exe** under [Releases](https://github.com/spookenb-dotcom/Mona-Tool/releases) og dobbeltklik på den. Installationen er på dansk, kræver ikke administrator, og Python og ffmpeg følger med. Bagefter åbner *Mona* i Start-menuen scanneren i sit eget vindue med *Lav lydbog* klar. Viser Windows "Windows beskyttede din pc", så tryk *Flere oplysninger* og *Kør alligevel*. Se `windows/` for hvordan installeren bygges.

Uden installer: dobbeltklik på `index.html` (åbner biblioteket) (åbner i Edge/Chrome). Kræver internet første gang.

## Start på mobil
Mobilen skal hente appen fra en webadresse (https). Når den er lagt online, kan den føjes til hjemmeskærmen som en app.

## Filer
- `konto.html` (bibliotek og konto), `laeser.html` (mine bøger og læser), `scanner.html` (scanner), `nav.js`/`nav.css` (fælles navigation), `style.css` – brugerfladen
- `app.js` – sider, kamera (også hurtig-scan), OCR (Tesseract.js) og lagring
- `batch.js` – sideskift-detektor, sidetal og dubletter (test: `node test/batch-test.js`)
- `sorter.js` – sortering af sider med træk og slip
- `lydbog.js` – knappen *Lav lydbog* (fotos → e-bog → lydbog)
- `lydbog/` – lydbogsmodulet i Python og den lokale lydbog-server
- `android/` – Android-appen (WebView + telefonens tekst-til-tale i `AudiobookMaker.java`)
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
- Sprog: hver serie har `lang: 'en'` eller `lang: 'da'` i `katalog.js`, og bogen har `lang: en` i forhovedet. Engelsk er hovedkataloget (7 internationale serier står først); de 7 danske serier kan stadig vælges. Engelske bøger bruger `## Chapter …` og faktabokse med titlen *Historical Notes*, og EPUB'ens faste tekster og oplæsningsstemmen følger bogens sprog. Billedtekster i engelske bøger skal nævne *public domain*, *copyright* eller *licence*.
- Nye bøger: læg en `bogN.md` og en `billeder.json` i `serier/<serie>/` og tilføj bogen under `boeger` i `katalog.js`. Formatet står i toppen af `serier.js`. Test: `node test/serier.test.js` (kræver jszip).
