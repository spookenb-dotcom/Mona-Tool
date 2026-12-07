# Test af APK'en i en Android-emulator

Bruges når appen skal testes uden en rigtig telefon (fx i en cloud-container uden internet og uden KVM).

- `make_test_build.sh <android-mappe>` laver en TEST-udgave af APK'en med en testnøgle. Den henter alt fra
  `spookenb-dotcom.github.io` og `cdn.jsdelivr.net` fra en lokal server på `172.17.0.1:8000` og slår WebView-fejlfinding til.
  Den rigtige app ændres ikke.
- `server.py <mappe med web-appen>` er den lokale server. npm-pakkerne (tesseract.js, tesseract.js-core, jszip,
  @tesseract.js-data/dan og eng) pakkes ud under `$PKGS`.
- Emulator: Docker-billedet `budtmo/docker-android:emulator_11.0` med `ANDROID_I_WANT_MY_TCG=yes` og `-accel off`
  kører uden KVM, men meget langsomt.

Kendte begrænsninger ved softwareemulering (ikke fejl i appen): JavaScript regner forkert med heltal (CRC32 i zip-filer
og Tesseract fejler), systemet genstarter af og til, og Android 14 er for langsom til at bruge.
