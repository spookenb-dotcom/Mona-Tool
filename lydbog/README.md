# Mona – lydbogsmodul (version 0.1)

Laver en lydbog ud fra en **EPUB** (fx fra scanner-modulet) eller en **tekstfil** fra en scanning.
Resultatet er én MP3 pr. kapitel og/eller én **M4B** med kapitelmærker og forside.

## Kom i gang på Windows
Nemmest: hent **Mona-Setup.exe** under *Releases* på GitHub. Den installerer scanner, lydbog-server og ffmpeg, så du ikke skal bruge Python eller .bat-filer. Ellers:

1. Installer Python 3.10+ fra python.org (sæt flueben i "Add to PATH").
2. Installer ffmpeg: åbn PowerShell og skriv `winget install Gyan.FFmpeg`
3. Træk en `.epub` eller `.txt` over på **lav_lydbog.bat**. Første gang installeres det, der mangler.

Dobbeltklikker du på **lav_lydbog.bat** uden en bog, starter lydbog-serveren og scanneren åbner i browseren. Så laver knappen *Lav lydbog* i scanneren det hele med ét tryk.

Eller fra kommandolinjen i denne mappe:
```
python -m pip install -r requirements.txt
python -m mona_lydbog "Min bog.epub"                      # dansk kvindestemme, MP3 + M4B
python -m mona_lydbog "Min bog.epub" --køn mand --tempo 1.1
python -m mona_lydbog "scan.txt" --kun-kapitler 1-2       # hurtig prøve
python -m mona_lydbog "bog.epub" --motor piper            # helt offline
python -m mona_lydbog --vis-stemmer
python -m mona_lydbog --server --aabn                     # lydbog-server + scanner på http://localhost:8765
python -m mona_lydbog --server --lan                      # også for mobiler på samme wifi
python -m mona_lydbog --server --motor piper              # serveren bruger offline-stemmen
```

## Lydbog-serveren
Kører kun på denne pc (127.0.0.1), medmindre `--lan` er sat. Scanneren sender EPUB'en til `POST /api/lydbog`, følger med på `GET /api/job/<id>` og henter M4B og en ZIP med MP3-filerne. Lydbøgerne gemmes i `Dokumenter\Mona\Lydbøger\<titel> - lydbog\` sammen med EPUB'en. Kun scanneren på GitHub Pages og sider på localhost må bruge serveren. Fra Python: `from mona_lydbog.server import serve, make_server`.
Lydbogen lægges i en mappe ved siden af bogen: `Min bog - lydbog\`.
Bliver den afbrudt, kan du bare køre samme kommando igen: færdige bidder genbruges.

## Stemmer
| Motor | Dansk | Engelsk | Pris | Internet |
|---|---|---|---|---|
| `edge` (standard) | Christel (kvinde), Jeppe (mand) | Ava, Andrew (multilingual) | Gratis | Ja |
| `piper` | talesyntese (mand, kun én) | Amy, Ryan | Gratis | Kun første gang |
| `azure` | Christel, Jeppe | Ava, Andrew | ca. 15 $ pr. mio. tegn (500.000 gratis/md) | Ja |

`edge` bruger en uofficiel adgang og må kun bruges privat. Til alt, der sælges, brug `azure` (Microsofts officielle API):
opret en *Speech*-ressource i Azure-portalen, og sæt `AZURE_SPEECH_KEY` og `AZURE_SPEECH_REGION` (fx `westeurope`) som miljøvariabler.
`python -m mona_lydbog "bog.epub" --motor azure`

## Tekstfiler fra scanning
Kapitler findes ud fra linjer som `Kapitel 3`, `Chapter IV`, `Del 2`, `Forord`, `Prolog` eller `# Titel`.
Orddeling over linjeskift og linjer, der kun er et sidetal, renses væk.

## Test
`python -m pytest tests` (bruger en bip-motor, så der kræves ikke internet).
