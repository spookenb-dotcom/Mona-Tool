# Mona til Google Play

To udgaver bygges med Gradle (`android/build.gradle`):

| Udgave | Til | Indhold |
| --- | --- | --- |
| `play` | Google Play (AAB) | Hede 0–3, ingen køb eller links til køb (WebView sender `MonaPlay/1`) |
| `full` | Testere (APK) | Alt, som på hjemmesiden |

Begge har pakkenavnet `dk.monatool.scanner`, target API 36 og versionCode 7.

## Byg på pc'en (nøglen forlader aldrig pc'en)

Kræver Android Studio (eller JDK 17 + Android SDK 36). I en terminal i `android`-mappen:

1. `set MONA_KEYSTORE=C:\sti\til\mona-tool.keystore`
2. `set MONA_KS_PASS=` efterfulgt af adgangskoden (skriv den selv, gem den ikke i filer)
3. `gradle bundlePlayRelease` giver `build\outputs\bundle\playRelease\mona-play-release.aab`
4. `gradle assembleFullRelease` giver `build\outputs\apk\full\release\mona-full-release.apk`

Slå *Play App Signing* til i Play Console, og upload AAB'en. Nøglen bliver så upload-nøgle.

## Test Play-udgaven i en browser

Åbn konsollen på siden og skriv `localStorage.monaPlayTest = '1'`, og genindlæs. Fjern det igen med
`localStorage.removeItem('monaPlayTest')`.

Den gamle `build.sh` (uden Gradle) bygger stadig den fulde udgave.
