# Mona Tool – lydbogsmodul (version 0.1)

Laver en lydbog ud fra en **EPUB** (fx fra scanner-modulet) eller en **tekstfil** fra en scanning.
Resultatet er én MP3 pr. kapitel og/eller én **M4B** med kapitelmærker og forside.

## Kom i gang på Windows
1. Installer Python 3.10+ fra python.org (sæt flueben i "Add to PATH").
2. Installer ffmpeg: åbn PowerShell og skriv `winget install Gyan.FFmpeg`
3. Træk en `.epub` eller `.txt` over på **lav_lydbog.bat**. Første gang installeres det, der mangler.

Eller fra kommandolinjen i denne mappe:
```
python -m pip install -r requirements.txt
python -m mona_lydbog "Min bog.epub"                      # dansk kvindestemme, MP3 + M4B
python -m mona_lydbog "Min bog.epub" --køn mand --tempo 1.1
python -m mona_lydbog "scan.txt" --kun-kapitler 1-2       # hurtig prøve
python -m mona_lydbog "bog.epub" --motor piper            # helt offline
python -m mona_lydbog --vis-stemmer
```
Lydbogen lægges i en mappe ved siden af bogen: `Min bog - lydbog\`.
Bliver den afbrudt, kan du bare køre samme kommando igen: færdige bidder genbruges.

## Stemmer
| Motor | Dansk | Engelsk | Pris | Internet |
|---|---|---|---|---|
| `edge` (standard) | Christel (kvinde), Jeppe (mand) | Ava, Andrew (multilingual) | Gratis | Ja |
| `piper` | talesyntese (mand, kun én) | Amy, Ryan | Gratis | Kun første gang |

## Tekstfiler fra scanning
Kapitler findes ud fra linjer som `Kapitel 3`, `Chapter IV`, `Del 2`, `Forord`, `Prolog` eller `# Titel`.
Orddeling over linjeskift og linjer, der kun er et sidetal, renses væk.

## Test
`python -m pytest tests` (bruger en bip-motor, så der kræves ikke internet).
