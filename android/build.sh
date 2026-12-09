#!/bin/bash
# Bygger Mona-APK uden Gradle: aapt + javac + dx + zipalign + apksigner (Ubuntu-pakker).
set -eo pipefail
cd "$(dirname "$0")"
SDK=$(ls -d /usr/lib/android-sdk/platforms/android-* 2>/dev/null | sort -V | tail -1)/android.jar
[ -f "$SDK" ] || SDK=$(ls /usr/lib/android-sdk/platforms/*/android.jar | head -1)
rm -rf build && mkdir -p build/gen build/classes
aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -I "$SDK" -F build/unsigned.apk
javac -nowarn -source 8 -target 8 -bootclasspath "$SDK" -d build/classes build/gen/dk/monatool/scanner/R.java $(find src -name '*.java') -Xlint:none
dalvik-exchange --dex --output=build/classes.dex build/classes
(cd build && cp unsigned.apk app.apk && aapt add app.apk classes.dex >/dev/null)
zipalign -f -p 4 build/app.apk build/aligned.apk
apksigner sign --ks "${KEYSTORE:-mona-tool.keystore}" --ks-pass "pass:${KSPASS:?}" --ks-key-alias mona --out build/MonaTool.apk build/aligned.apk
apksigner verify -v build/MonaTool.apk | head -5
