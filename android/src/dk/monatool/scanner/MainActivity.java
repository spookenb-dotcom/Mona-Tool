package dk.monatool.scanner;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import android.view.Window;
import android.webkit.JsResult;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceError;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends Activity {
    static final String START_URL = "https://spookenb-dotcom.github.io/Mona-Tool/";
    static final String HOST = "spookenb-dotcom.github.io";
    static final int MIN_WEBVIEW = 90;
    static final int REQ_CAM_WEB = 1, REQ_CAM_CHOOSER = 2, REQ_STORAGE = 3, REQ_FILES = 10;

    // Fanger web-appens downloads (blob-links) og sender filen til Android.
    static final String SHIM = "(function(){if(window.__monaShim)return;window.__monaShim=1;"
        + "var o=HTMLAnchorElement.prototype.click;"
        + "HTMLAnchorElement.prototype.click=function(){var h=this.href||'';"
        + "if(this.download&&(h.indexOf('blob:')==0||h.indexOf('data:')==0)){var n=this.download;"
        + "fetch(h).then(function(r){return r.blob();}).then(function(b){var f=new FileReader();"
        + "f.onload=function(){var s=f.result;MonaAndroid.saveFile(n,b.type||'application/octet-stream',s.substring(s.indexOf(',')+1));};"
        + "f.readAsDataURL(b);}).catch(function(e){alert((window.T?T('Kunne ikke gemme filen:'):'Could not save the file:')+' '+e);});return;}"
        + "return o.apply(this,arguments);};})();";

    WebView web;
    PermissionRequest pendingWebPerm;
    ValueCallback<Uri[]> fileCallback;
    WebChromeClient.FileChooserParams pendingParams;
    File photoFile;
    String pName, pMime; byte[] pData;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor("#82304e"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#fbf5f4"));
        // Android 15+ tegner appen under status- og navigationslinjen (edge-to-edge). Rammen får linjernes højde
        // som polstring i temafarven, så WebView'en aldrig ligger under dem.
        final FrameLayout ramme = new FrameLayout(this);
        ramme.setBackgroundColor(Color.parseColor("#82304e"));
        ramme.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 30) {
            ramme.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                    android.graphics.Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                    v.setPadding(b.left, b.top, b.right, b.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
            WindowInsetsController c = w.getInsetsController();
            if (c != null) c.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        }
        setContentView(ramme);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        // Google Play-udgaven sender "MonaPlay/1" i user agent; siden viser så kun hede 0–3 og intet køb (se katalog.js).
        String ua = getString(R.string.ua_suffix);
        if (ua.length() > 0) s.setUserAgentString(s.getUserAgentString() + " " + ua);
        web.addJavascriptInterface(new Bridge(), "MonaAndroid");
        web.addJavascriptInterface(new AudiobookMaker(this, web), "MonaLydbog");

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return handleUrl(url); }
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return handleUrl(r.getUrl().toString()); }
            @Override public void onPageFinished(WebView v, String url) { v.evaluateJavascript(SHIM, null); }
            // Ingen forbindelse (fx første start uden net): vis en dansk side med "Prøv igen" i stedet for Chromes engelske fejlside.
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) showOffline(v);
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(new Runnable() { public void run() {
                    boolean wantsCam = false;
                    for (String r : req.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) wantsCam = true;
                    if (!wantsCam) { req.deny(); return; }
                    if (hasCam()) { req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); }
                    else { pendingWebPerm = req; requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAM_WEB); }
                }});
            }
            // Web-appens alert()/confirm() som almindelige danske dialoger (ellers står der "The page at ... says").
            @Override public boolean onJsAlert(WebView v, String url, String msg, final JsResult res) {
                new AlertDialog.Builder(MainActivity.this).setTitle("Mona").setMessage(msg).setCancelable(false)
                    .setPositiveButton("OK", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) { res.confirm(); } })
                    .show();
                return true;
            }
            @Override public boolean onJsConfirm(WebView v, String url, String msg, final JsResult res) {
                new AlertDialog.Builder(MainActivity.this).setTitle("Mona").setMessage(msg)
                    .setPositiveButton("OK", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) { res.confirm(); } })
                    .setNegativeButton(tr("Annuller", "Cancel"), new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) { res.cancel(); } })
                    .setOnCancelListener(new DialogInterface.OnCancelListener() { public void onCancel(DialogInterface d) { res.cancel(); } })
                    .show();
                return true;
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                if (p.isCaptureEnabled() && !hasCam()) {
                    pendingParams = p;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAM_CHOOSER);
                } else openChooser(p);
                return true;
            }
        });

        if (b != null) web.restoreState(b); else web.loadUrl(START_URL);
        cleanShared();
        checkWebViewVersion();
    }

    static String offlineHtml(boolean en) {
        return "<!DOCTYPE html><html lang='" + (en ? "en" : "da") + "'><head><meta charset='utf-8'>"
        + "<meta name='viewport' content='width=device-width,initial-scale=1'><style>"
        + "body{font-family:sans-serif;background:#fbf5f4;color:#222;margin:0;padding:48px 24px;text-align:center}"
        + "h1{color:#82304e;font-size:1.5em}p{font-size:1.1em;line-height:1.5}"
        + "button{background:#82304e;color:#fff;border:0;border-radius:10px;font-size:1.2em;padding:14px 28px;margin-top:16px}"
        + "</style></head><body><h1>" + (en ? "No connection" : "Ingen forbindelse") + "</h1>"
        + "<p>" + (en ? "Mona needs internet the first time it starts. Check that wifi or mobile data is turned on." : "Mona skal bruge internet første gang, den starter. Tjek at wifi eller mobildata er slået til.") + "</p>"
        + "<button onclick=\"location.href='" + START_URL + "'\">" + (en ? "Try again" : "Prøv igen") + "</button>"
        + "<p style='font-size:.9em;color:#666'>" + (en ? "The app will try again by itself in a moment." : "Appen prøver selv igen om lidt.") + "</p>"
        + "<script>setTimeout(function(){location.href='" + START_URL + "'},15000)</script></body></html>";
    }

    void showOffline(WebView v) {
        v.stopLoading();
        v.loadDataWithBaseURL("about:blank", offlineHtml(en(this)), "text/html", "utf-8", null);
    }

    /** Fjerner gamle fotos og delte filer (kamerabilleder fylder flere MB hver). */
    void cleanShared() {
        File[] files = PhotoProvider.dir(this).listFiles();
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - 2L * 24 * 3600 * 1000;
        for (File f : files) if (f.lastModified() < cutoff || f.length() == 0) f.delete();
    }

    /** Tekstgenkendelsen kræver en nogenlunde ny "Android System WebView". Advar, hvis telefonens er for gammel. */
    void checkWebViewVersion() {
        int major = 0;
        try {
            Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(WebSettings.getDefaultUserAgent(this));
            if (m.find()) major = Integer.parseInt(m.group(1));
        } catch (Exception e) { return; }
        if (major == 0 || major >= MIN_WEBVIEW) return;
        // Højst hver tredje dag, så advarslen ikke kommer ved hver start.
        android.content.SharedPreferences sp = getSharedPreferences("mona", MODE_PRIVATE);
        long now = System.currentTimeMillis();
        if (now - sp.getLong("webviewWarned", 0) < 3L * 24 * 3600 * 1000) return;
        sp.edit().putLong("webviewWarned", now).apply();
        new AlertDialog.Builder(this)
            .setTitle(tr("Opdater Android System WebView", "Update Android System WebView"))
            .setMessage(tr("Telefonens WebView er version " + major + ". Tekstgenkendelsen virker måske ikke, før den er opdateret.\n\n"
                + "Åbn Google Play, søg efter \"Android System WebView\" og tryk Opdater. Opdater også Google Chrome, hvis den findes.",
                "The phone's WebView is version " + major + ". Text recognition may not work until it is updated.\n\n"
                + "Open Google Play, search for \"Android System WebView\" and tap Update. Also update Google Chrome if it is installed."))
            .setPositiveButton(tr("Åbn Google Play", "Open Google Play"), new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.webview"))); }
                catch (ActivityNotFoundException e) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview"))); }
                    catch (ActivityNotFoundException e2) { /* ignorér */ }
                }
            }})
            .setNegativeButton(tr("Senere", "Later"), null)
            .show();
    }

    boolean hasCam() { return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; }

    boolean handleUrl(String url) {
        Uri u = Uri.parse(url);
        if (HOST.equalsIgnoreCase(u.getHost())) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* ignorér */ }
        return true;
    }

    void openChooser(WebChromeClient.FileChooserParams p) {
        Intent camera = null;
        if (hasCam() && getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) {
            photoFile = new File(PhotoProvider.dir(this), "foto_" + System.currentTimeMillis() + ".jpg");
            Uri out = PhotoProvider.uriFor(photoFile);
            camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            camera.putExtra(MediaStore.EXTRA_OUTPUT, out);
            camera.setClipData(ClipData.newRawUri("", out));
            camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } else photoFile = null;

        // Hvilke filtyper beder siden om? (accept="audio/*,.mp3" osv.) Kun billeder: kamera + billedvælger som før.
        // Andet (lyd, EPUB): en almindelig filvælger med de rigtige typer, ellers åbner "➕ Lyd" galleriet.
        ArrayList<String> typer = new ArrayList<String>();
        String[] acc = p.getAcceptTypes();
        if (acc != null) for (String a : acc) if (a != null) for (String t : a.split(",")) {
            t = t.trim().toLowerCase();
            if (t.isEmpty()) continue;
            if (t.startsWith(".")) {
                String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.substring(1));
                if (m == null && (t.equals(".m4b") || t.equals(".opus"))) m = "audio/*";
                if (m == null && t.equals(".epub")) m = "application/epub+zip";
                if (m != null && !typer.contains(m)) typer.add(m);
            } else if (!typer.contains(t)) typer.add(t);
        }
        boolean kunBilleder = true;
        for (String t : typer) if (!t.startsWith("image/")) kunBilleder = false;

        Intent target;
        if (!kunBilleder) {
            photoFile = null;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType(typer.size() == 1 ? typer.get(0) : "*/*");
            if (typer.size() > 1) pick.putExtra(Intent.EXTRA_MIME_TYPES, typer.toArray(new String[0]));
            if (p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            target = Intent.createChooser(pick, tr("Vælg filer", "Choose files"));
        } else if (p.isCaptureEnabled() && camera != null) {
            target = camera;
        } else {
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType("image/*");
            if (p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            target = Intent.createChooser(pick, tr("Vælg billeder", "Choose pictures"));
            if (camera != null) target.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{camera});
        }
        try { startActivityForResult(target, REQ_FILES); }
        catch (ActivityNotFoundException e) {
            Toast.makeText(this, tr("Ingen app kan åbne filerne", "No app can open these files"), Toast.LENGTH_LONG).show();
            fileCallback.onReceiveValue(null); fileCallback = null;
        }
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req != REQ_FILES) { super.onActivityResult(req, res, data); return; }
        if (fileCallback == null) return;
        Uri[] result = null;
        if (res == RESULT_OK) {
            ArrayList<Uri> list = new ArrayList<Uri>();
            if (data != null && data.getClipData() != null && data.getData() == null) {
                ClipData cd = data.getClipData();
                for (int i = 0; i < cd.getItemCount(); i++) if (cd.getItemAt(i).getUri() != null) list.add(cd.getItemAt(i).getUri());
            } else if (data != null && data.getData() != null) {
                list.add(data.getData());
            }
            if (list.isEmpty() && photoFile != null && photoFile.length() > 0) list.add(PhotoProvider.uriFor(photoFile));
            if (!list.isEmpty()) result = list.toArray(new Uri[0]);
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    @Override public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (req == REQ_CAM_WEB && pendingWebPerm != null) {
            if (ok) pendingWebPerm.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else pendingWebPerm.deny();
            pendingWebPerm = null;
        } else if (req == REQ_CAM_CHOOSER && pendingParams != null) {
            WebChromeClient.FileChooserParams p = pendingParams; pendingParams = null;
            openChooser(p);
        } else if (req == REQ_STORAGE && pData != null) {
            if (ok) saveNow(pName, pMime, pData);
            else Toast.makeText(this, tr("Kan ikke gemme uden adgang til lager", "Cannot save without storage access"), Toast.LENGTH_LONG).show();
            pData = null;
        }
    }

    // ------------------------------------------------------------------ sprog
    // Appens sprog vælges i web-appen (i18n.js) og gemmes her via MonaAndroid.setLang, så dialoger og
    // offline-siden følger med. Engelsk er standard.
    static boolean en(android.content.Context c) {
        return !"da".equals(c.getSharedPreferences("mona", android.content.Context.MODE_PRIVATE).getString("lang", "en"));
    }
    static String tr(android.content.Context c, String da, String en) { return en(c) ? en : da; }
    String tr(String da, String en) { return tr(this, da, en); }

    class Bridge {
        @JavascriptInterface public void setLang(String l) {
            if ("da".equals(l) || "en".equals(l)) getSharedPreferences("mona", MODE_PRIVATE).edit().putString("lang", l).apply();
        }
        @JavascriptInterface public void saveFile(final String name, final String mime, final String b64) {
            final byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            runOnUiThread(new Runnable() { public void run() {
                if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    pName = name; pMime = mime; pData = bytes;
                    requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
                } else saveNow(name, mime, bytes);
            }});
        }
    }

    void saveNow(String name, String mime, byte[] bytes) {
        String safe = name.replaceAll("[\\\\/:*?\"<>|]+", "").trim();
        if (safe.isEmpty()) safe = tr("bog", "book");
        boolean saved = false;
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put("_display_name", safe);
                v.put("mime_type", mime);
                v.put("relative_path", Environment.DIRECTORY_DOWNLOADS + "/Mona");
                Uri u = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                OutputStream os = getContentResolver().openOutputStream(u);
                os.write(bytes); os.close();
            } else {
                File d = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Mona");
                d.mkdirs();
                FileOutputStream os = new FileOutputStream(new File(d, safe));
                os.write(bytes); os.close();
            }
            saved = true;
        } catch (Exception e) { /* gem kun til deling */ }

        File shareFile = null;
        try {
            shareFile = new File(PhotoProvider.dir(this), safe);
            FileOutputStream os = new FileOutputStream(shareFile);
            os.write(bytes); os.close();
        } catch (Exception e) { shareFile = null; }

        final File sf = shareFile; final String fm = mime;
        AlertDialog.Builder dlg = new AlertDialog.Builder(this)
            .setTitle(saved ? tr("Filen er gemt", "The file is saved") : tr("Kunne ikke gemme i Overførsler", "Could not save in Downloads"))
            .setMessage(saved ? safe + tr("\n\nligger i mappen Overførsler (Download) › Mona.", "\n\nis in the folder Downloads › Mona.") : tr("Du kan stadig dele filen, fx sende den på mail.", "You can still share the file, for example by e-mail."))
            .setPositiveButton("OK", null);
        if (sf != null) dlg.setNeutralButton(tr("Del / send", "Share / send"), new DialogInterface.OnClickListener() {
            public void onClick(DialogInterface d, int which) { share(sf, fm); }
        });
        dlg.show();
    }

    void share(File f, String mime) {
        Uri u = PhotoProvider.uriFor(f);
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType(mime);
        i.putExtra(Intent.EXTRA_STREAM, u);
        i.setClipData(ClipData.newRawUri("", u));
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try { startActivity(Intent.createChooser(i, tr("Del ", "Share ") + f.getName())); } catch (ActivityNotFoundException e) { /* ignorér */ }
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
