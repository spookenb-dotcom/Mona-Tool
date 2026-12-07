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
import android.view.Window;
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

public class MainActivity extends Activity {
    static final String START_URL = "https://spookenb-dotcom.github.io/Mona-Tool/";
    static final String HOST = "spookenb-dotcom.github.io";
    static final int REQ_CAM_WEB = 1, REQ_CAM_CHOOSER = 2, REQ_STORAGE = 3, REQ_FILES = 10;

    // Fanger web-appens downloads (blob-links) og sender filen til Android.
    static final String SHIM = "(function(){if(window.__monaShim)return;window.__monaShim=1;"
        + "var o=HTMLAnchorElement.prototype.click;"
        + "HTMLAnchorElement.prototype.click=function(){var h=this.href||'';"
        + "if(this.download&&(h.indexOf('blob:')==0||h.indexOf('data:')==0)){var n=this.download;"
        + "fetch(h).then(function(r){return r.blob();}).then(function(b){var f=new FileReader();"
        + "f.onload=function(){var s=f.result;MonaAndroid.saveFile(n,b.type||'application/octet-stream',s.substring(s.indexOf(',')+1));};"
        + "f.readAsDataURL(b);}).catch(function(e){alert('Kunne ikke gemme filen: '+e);});return;}"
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
        w.setStatusBarColor(Color.parseColor("#2f5d50"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#f5f2ea"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        web.addJavascriptInterface(new Bridge(), "MonaAndroid");
        web.addJavascriptInterface(new AudiobookMaker(this, web), "MonaLydbog");

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return handleUrl(url); }
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return handleUrl(r.getUrl().toString()); }
            @Override public void onPageFinished(WebView v, String url) { v.evaluateJavascript(SHIM, null); }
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

        Intent target;
        if (p.isCaptureEnabled() && camera != null) {
            target = camera;
        } else {
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType("image/*");
            if (p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            target = Intent.createChooser(pick, "Vælg billeder");
            if (camera != null) target.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{camera});
        }
        try { startActivityForResult(target, REQ_FILES); }
        catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Ingen app kan åbne billeder", Toast.LENGTH_LONG).show();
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
            else Toast.makeText(this, "Kan ikke gemme uden adgang til lager", Toast.LENGTH_LONG).show();
            pData = null;
        }
    }

    class Bridge {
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
        if (safe.isEmpty()) safe = "bog";
        boolean saved = false;
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put("_display_name", safe);
                v.put("mime_type", mime);
                v.put("relative_path", Environment.DIRECTORY_DOWNLOADS + "/Mona Tool");
                Uri u = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                OutputStream os = getContentResolver().openOutputStream(u);
                os.write(bytes); os.close();
            } else {
                File d = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Mona Tool");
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
            .setTitle(saved ? "Filen er gemt" : "Kunne ikke gemme i Overførsler")
            .setMessage(saved ? safe + "\n\nligger i mappen Overførsler (Download) › Mona Tool." : "Du kan stadig dele filen, fx sende den på mail.")
            .setPositiveButton("OK", null);
        if (sf != null) dlg.setNeutralButton("Del / send", new DialogInterface.OnClickListener() {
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
        try { startActivity(Intent.createChooser(i, "Del " + f.getName())); } catch (ActivityNotFoundException e) { /* ignorér */ }
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
