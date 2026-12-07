#!/bin/bash
# Laver en TEST-udgave af APK'en: alle forespørgsler til github.io og jsdelivr hentes fra en lokal server,
# fordi emulatoren i cloud-containeren ikke må nå internettet. Selve appen er ellers uændret.
set -e
SRC=$1; OUT=/tmp/testbuild
rm -rf $OUT && cp -r $SRC $OUT && cd $OUT
python3 - <<'PY'
import re
p='src/dk/monatool/scanner/MainActivity.java'; s=open(p).read()
hook='''
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); String h = u.getHost();
                if (!"spookenb-dotcom.github.io".equals(h) && !"cdn.jsdelivr.net".equals(h)) return null;
                try {
                    java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL("http://172.17.0.1:8000/" + h + u.getEncodedPath()).openConnection();
                    int code = c.getResponseCode();
                    java.util.Map<String,String> hd = new java.util.HashMap<String,String>();
                    hd.put("Access-Control-Allow-Origin", "*");
                    String ct = c.getContentType(); if (ct == null) ct = "application/octet-stream";
                    String mime = ct.split(";")[0];
                    android.util.Log.i("MonaTest", code + " " + u);
                    return new android.webkit.WebResourceResponse(mime, "utf-8", code, code == 200 ? "OK" : "Not Found", hd, code == 200 ? c.getInputStream() : c.getErrorStream());
                } catch (Exception e) { android.util.Log.e("MonaTest", "fejl " + u, e); return null; }
            }'''
s=s.replace('web.setWebViewClient(new WebViewClient() {', 'web.setWebViewClient(new WebViewClient() {'+hook,1)
s=s.replace('super.onCreate(b);','super.onCreate(b);\n        WebView.setWebContentsDebuggingEnabled(true);',1)
open(p,'w').write(s)
m=open('AndroidManifest.xml').read().replace('android:allowBackup="true"','android:allowBackup="true" android:usesCleartextTraffic="true"')
open('AndroidManifest.xml','w').write(m)
PY
keytool -genkeypair -keystore test.keystore -storepass testtest -alias mona -keyalg RSA -dname CN=test -validity 100 >/dev/null 2>&1
KEYSTORE=test.keystore KSPASS=testtest bash ./build.sh
