package dk.monatool.scanner;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Lydbog på telefonen: web-appen sender bogens kapitler hertil (JavaScript-broen "MonaLydbog"),
 * telefonens egen tekst-til-tale indtaler dem, og hvert kapitel gemmes som .m4a (AAC) i
 * Overførsler/Mona/<titel> - lydbog/. Fremskridt sendes tilbage til window.MonaLydbogCB.
 *
 * Kobles på i MainActivity.onCreate:  web.addJavascriptInterface(new AudiobookMaker(this, web), "MonaLydbog");
 */
public class AudiobookMaker implements TextToSpeech.OnInitListener {
    static final int PENDING = -99;
    final Activity act;
    final WebView web;
    final TextToSpeech tts;
    volatile int initStatus = PENDING;
    volatile boolean busy = false, stopRequested = false;
    final Map<String, CountDownLatch> waiting = new ConcurrentHashMap<String, CountDownLatch>();
    final Map<String, Boolean> failed = new ConcurrentHashMap<String, Boolean>();

    public AudiobookMaker(Activity a, WebView w) {
        act = a; web = w; appCtx = a.getApplicationContext();
        tts = new TextToSpeech(a.getApplicationContext(), this);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { release(id, false); }
            @Override public void onError(String id) { release(id, true); }
            @Override public void onError(String id, int code) { release(id, true); }
        });
    }

    void release(String id, boolean err) {
        if (err) failed.put(id, true);
        CountDownLatch l = waiting.remove(id);
        if (l != null) l.countDown();
    }

    @Override public void onInit(int status) {
        initStatus = status;
        if (status == TextToSpeech.SUCCESS) tts.setLanguage(new Locale("da", "DK"));
    }

    // ------------------------------------------------------------------ til web-appen
    static android.content.Context appCtx; // til tr() i statiske metoder
    static String tr(String da, String en) { return appCtx == null ? en : MainActivity.tr(appCtx, da, en); }

    @JavascriptInterface public String info() {
        JSONObject o = new JSONObject();
        try {
            o.put("klar", initStatus != PENDING);
            if (initStatus == PENDING) return o.toString();
            if (initStatus != TextToSpeech.SUCCESS) {
                o.put("fejl", tr("Telefonen har ingen tekst-til-tale. Installer \"Talegenkendelse og -syntese fra Google\" fra Play Butik.", "The phone has no text-to-speech. Install \"Speech Recognition & Synthesis from Google\" from the Play Store."));
                return o.toString();
            }
            // Tjek stemmen til appens sprog (engelsk eller dansk). Selve lydbogen bruger bogens sprog.
            Locale da = MainActivity.en(act) ? Locale.UK : new Locale("da", "DK");
            boolean dansk = tts.isLanguageAvailable(da) >= TextToSpeech.LANG_AVAILABLE;
            o.put("dansk", dansk);
            o.put("motor", engineLabel());
            o.put("stemmer", voicesFor(da).size());
            if (!dansk) o.put("fejl", tr("Telefonen mangler en dansk stemme. Åbn Indstillinger › Tekst-til-tale og hent dansk.", "The phone is missing an English voice. Open Settings › Text-to-speech and download English."));
            o.put("i_gang", busy);
        } catch (Exception e) { /* tom info */ }
        return o.toString();
    }

    @JavascriptInterface public String start(String json) {
        if (initStatus != TextToSpeech.SUCCESS) return tr("Telefonens tekst-til-tale er ikke klar endnu.", "The phone's text-to-speech is not ready yet.");
        if (busy) return tr("Der bliver allerede lavet en lydbog.", "An audiobook is already being made.");
        final JSONObject job;
        try { job = new JSONObject(json); } catch (Exception e) { return tr("Ugyldige data fra appen.", "Invalid data from the app."); }
        if (Build.VERSION.SDK_INT < 29 && act.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            act.runOnUiThread(new Runnable() { public void run() {
                act.requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 31);
            }});
            return tr("Tillad appen at gemme filer, og tryk så Lav lydbog igen.", "Allow the app to save files, then tap Make audiobook again.");
        }
        busy = true; stopRequested = false;
        new Thread(new Runnable() { public void run() {
            try { make(job); }
            catch (StoppedException e) { send("stopped", null); }
            catch (Throwable e) {
                JSONObject o = new JSONObject();
                try { o.put("besked", e.getMessage() != null ? e.getMessage() : e.toString()); } catch (Exception x) { }
                send("error", o);
            } finally { busy = false; }
        }}, "lydbog").start();
        return "";
    }

    @JavascriptInterface public void stop() { stopRequested = true; tts.stop(); }

    // ------------------------------------------------------------------ selve arbejdet
    static class StoppedException extends Exception { }

    void make(JSONObject job) throws Exception {
        String title = job.optString("title", "Bog").trim();
        if (title.isEmpty()) title = "Bog";
        Locale loc = localeFor(job.optString("lang", "da"));
        tts.setLanguage(loc);
        Voice v = pickVoice(loc, job.optString("gender", "kvinde"));
        if (v != null) tts.setVoice(v);
        tts.setSpeechRate((float) job.optDouble("rate", 1.0));

        JSONArray chs = job.getJSONArray("chapters");
        int maxLen = Math.min(3000, TextToSpeech.getMaxSpeechInputLength() - 10);
        List<List<String>> all = new ArrayList<List<String>>();
        int total = 0;
        for (int i = 0; i < chs.length(); i++) {
            JSONObject c = chs.getJSONObject(i);
            List<String> pieces = new ArrayList<String>();
            String ct = c.optString("title", "").trim();
            if (!ct.isEmpty()) pieces.add(ct);
            pieces.addAll(split(c.optString("text", ""), maxLen));
            all.add(pieces);
            total += pieces.size();
        }
        if (total == 0) throw new Exception(tr("Der er ingen tekst at læse op.", "There is no text to read aloud."));

        File work = new File(act.getCacheDir(), "lydbog");
        deleteTree(work); work.mkdirs();
        String folder = safe(title, 60) + tr(" - lydbog", " - audiobook");
        List<String> saved = new ArrayList<String>();
        int done = 0;
        for (int ci = 0; ci < all.size(); ci++) {
            List<String> pieces = all.get(ci);
            String ct = chs.getJSONObject(ci).optString("title", "Kapitel " + (ci + 1));
            File m4a = new File(work, "kapitel.m4a");
            AacWriter enc = null;
            for (int pi = 0; pi < pieces.size(); pi++) {
                if (stopRequested) { if (enc != null) enc.abort(); throw new StoppedException(); }
                File wav = new File(work, "bid.wav");
                synth(pieces.get(pi), wav);
                Pcm pcm = readWav(wav);
                if (enc == null) enc = new AacWriter(m4a, pcm.rate);
                enc.write(pcm.toRate(enc.rate));
                boolean afterTitle = pi == 0 && pieces.size() > 1 && !chs.getJSONObject(ci).optString("title", "").trim().isEmpty();
                enc.silence(afterTitle ? 1.2 : 0.4);
                done++;
                progress((double) done / total * 0.98, tr("Indtaler kapitel " + (ci + 1) + " af " + all.size() + " (" + done + " af " + total + " bidder)",
                    "Recording chapter " + (ci + 1) + " of " + all.size() + " (" + done + " of " + total + " pieces)"));
            }
            if (enc == null) continue;
            enc.silence(1.5);
            enc.finish();
            String name = String.format(Locale.ROOT, "%02d - %s.m4a", ci + 1, safe(ct, 60));
            copyToDownloads(m4a, folder, name);
            saved.add(name);
            m4a.delete();
        }
        deleteTree(work);
        JSONObject o = new JSONObject();
        o.put("filer", new JSONArray(saved));
        o.put("mappe", "Overførsler › Mona › " + folder);
        send("done", o);
    }

    void synth(String text, File out) throws Exception {
        String id = "bid" + System.nanoTime();
        CountDownLatch l = new CountDownLatch(1);
        waiting.put(id, l);
        out.delete();
        int r = tts.synthesizeToFile(text, new Bundle(), out, id);
        if (r != TextToSpeech.SUCCESS) { waiting.remove(id); throw new Exception(tr("Telefonens stemme kunne ikke indtale teksten.", "The phone's voice could not record the text.")); }
        while (!l.await(500, TimeUnit.MILLISECONDS)) {
            if (stopRequested) { waiting.remove(id); throw new StoppedException(); }
        }
        if (failed.remove(id) != null || !out.exists() || out.length() <= 44) {
            if (stopRequested) throw new StoppedException();
            throw new Exception(tr("Telefonens stemme fejlede. Tjek at dansk stemme er hentet i Indstillinger › Tekst-til-tale.", "The phone's voice failed. Check that a voice for the book's language is downloaded in Settings › Text-to-speech."));
        }
    }

    // ------------------------------------------------------------------ WAV (16-bit PCM)
    static class Pcm {
        short[] s; int rate;
        Pcm(short[] s, int rate) { this.s = s; this.rate = rate; }
        short[] toRate(int r) {
            if (r == rate || s.length == 0) return s;
            int n = (int) ((long) s.length * r / rate);
            short[] o = new short[n];
            for (int i = 0; i < n; i++) {
                double x = (double) i * rate / r; int a = (int) x; int b = Math.min(a + 1, s.length - 1);
                double f = x - a; o[i] = (short) (s[a] * (1 - f) + s[b] * f);
            }
            return o;
        }
    }

    static Pcm readWav(File f) throws Exception {
        byte[] d = new byte[(int) f.length()];
        RandomAccessFile raf = new RandomAccessFile(f, "r");
        try { raf.readFully(d); } finally { raf.close(); }
        if (d.length < 12 || d[0] != 'R' || d[1] != 'I' || d[2] != 'F' || d[3] != 'F') throw new Exception(tr("Ukendt lydformat fra telefonens stemme.", "Unknown sound format from the phone's voice."));
        int pos = 12, channels = 1, rate = 22050, bits = 16, dataOff = -1, dataLen = 0;
        while (pos + 8 <= d.length) {
            String id = new String(d, pos, 4, "US-ASCII");
            int len = le32(d, pos + 4);
            if (id.equals("fmt ")) { channels = le16(d, pos + 10); rate = le32(d, pos + 12); bits = le16(d, pos + 22); }
            else if (id.equals("data")) { dataOff = pos + 8; dataLen = (len <= 0 || dataOff + len > d.length) ? d.length - dataOff : len; break; }
            pos += 8 + Math.max(0, len) + (len & 1);
        }
        if (dataOff < 0) throw new Exception(tr("Tom lyd fra telefonens stemme.", "Empty sound from the phone's voice."));
        if (bits != 16) throw new Exception(tr("Telefonens stemme bruger et lydformat, appen ikke kender (", "The phone's voice uses a sound format the app does not know (") + bits + " bit).");
        channels = Math.max(1, channels);
        int frames = dataLen / (2 * channels);
        short[] s = new short[frames];
        for (int i = 0; i < frames; i++) {
            int sum = 0;
            for (int c = 0; c < channels; c++) sum += (short) le16(d, dataOff + 2 * (i * channels + c));
            s[i] = (short) (sum / channels);
        }
        return new Pcm(s, rate);
    }
    static int le16(byte[] d, int p) { return (d[p] & 0xff) | ((d[p + 1] & 0xff) << 8); }
    static int le32(byte[] d, int p) { return le16(d, p) | (le16(d, p + 2) << 16); }

    // ------------------------------------------------------------------ AAC-koder (.m4a)
    static class AacWriter {
        final MediaCodec codec; final MediaMuxer muxer; final int rate;
        final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        int track = -1; boolean started = false; long samples = 0;

        AacWriter(File out, int rate) throws Exception {
            this.rate = rate;
            MediaFormat f = MediaFormat.createAudioFormat("audio/mp4a-latm", rate, 1);
            f.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            f.setInteger(MediaFormat.KEY_BIT_RATE, 64000);
            f.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);
            codec = MediaCodec.createEncoderByType("audio/mp4a-latm");
            codec.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            codec.start();
            out.delete();
            muxer = new MediaMuxer(out.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        }

        void silence(double sec) { write(new short[(int) (sec * rate)]); }

        void write(short[] s) {
            int i = 0;
            while (i < s.length) {
                int idx = codec.dequeueInputBuffer(10000);
                if (idx >= 0) {
                    ByteBuffer b = codec.getInputBuffer(idx);
                    b.clear();
                    int n = Math.min(s.length - i, b.remaining() / 2);
                    for (int k = 0; k < n; k++) { short v = s[i + k]; b.put((byte) (v & 0xff)); b.put((byte) ((v >> 8) & 0xff)); }
                    codec.queueInputBuffer(idx, 0, n * 2, samples * 1000000L / rate, 0);
                    samples += n; i += n;
                }
                drain(false);
            }
        }

        void drain(boolean untilEnd) {
            while (true) {
                int idx = codec.dequeueOutputBuffer(info, untilEnd ? 10000 : 0);
                if (idx == MediaCodec.INFO_TRY_AGAIN_LATER) { if (untilEnd) continue; return; }
                if (idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    track = muxer.addTrack(codec.getOutputFormat()); muxer.start(); started = true; continue;
                }
                if (idx < 0) continue;
                ByteBuffer out = codec.getOutputBuffer(idx);
                if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) info.size = 0;
                if (info.size > 0 && started) {
                    out.position(info.offset); out.limit(info.offset + info.size);
                    muxer.writeSampleData(track, out, info);
                }
                codec.releaseOutputBuffer(idx, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return;
            }
        }

        void finish() {
            int idx;
            while ((idx = codec.dequeueInputBuffer(10000)) < 0) drain(false);
            codec.queueInputBuffer(idx, 0, 0, samples * 1000000L / rate, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            drain(true);
            codec.stop(); codec.release();
            if (started) muxer.stop();
            muxer.release();
        }

        void abort() {
            try { codec.stop(); } catch (Exception e) { }
            codec.release();
            try { if (started) muxer.stop(); } catch (Exception e) { }
            muxer.release();
        }
    }

    // ------------------------------------------------------------------ hjælpere
    void copyToDownloads(File src, String folder, String name) throws Exception {
        OutputStream os;
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put("_display_name", name);
            v.put("mime_type", "audio/mp4");
            v.put("relative_path", Environment.DIRECTORY_DOWNLOADS + "/Mona/" + folder);
            Uri u = act.getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
            if (u == null) throw new Exception(tr("Kunne ikke gemme i Overførsler.", "Could not save in Downloads."));
            os = act.getContentResolver().openOutputStream(u);
        } else {
            File d = new File(new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Mona"), folder);
            d.mkdirs();
            os = new FileOutputStream(new File(d, name));
        }
        InputStream in = new FileInputStream(src);
        try {
            byte[] buf = new byte[65536]; int n;
            while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
        } finally { in.close(); os.close(); }
    }

    /** Del tekst i bidder ved afsnit og sætninger, så de holder sig under maxLen tegn. */
    static List<String> split(String text, int maxLen) {
        List<String> out = new ArrayList<String>();
        for (String para : text.split("\\n\\s*\\n")) {
            String p = para.replaceAll("\\s+", " ").trim();
            if (p.isEmpty()) continue;
            StringBuilder cur = new StringBuilder();
            for (String sent : p.split("(?<=[.!?…:;])\\s+")) {
                while (sent.length() > maxLen) { // meget lang sætning: skær ved et mellemrum
                    int cut = sent.lastIndexOf(' ', maxLen); if (cut < maxLen / 2) cut = maxLen;
                    if (cur.length() > 0) { out.add(cur.toString()); cur.setLength(0); }
                    out.add(sent.substring(0, cut).trim()); sent = sent.substring(cut).trim();
                }
                if (cur.length() + sent.length() + 1 > maxLen && cur.length() > 0) { out.add(cur.toString()); cur.setLength(0); }
                if (cur.length() > 0) cur.append(' ');
                cur.append(sent);
            }
            if (cur.length() > 0) out.add(cur.toString());
        }
        return out;
    }

    static Locale localeFor(String lang) {
        if ("en".equals(lang)) return Locale.US;
        if ("no".equals(lang)) return new Locale("nb", "NO");
        if ("sv".equals(lang)) return new Locale("sv", "SE");
        if ("de".equals(lang)) return Locale.GERMANY;
        return new Locale("da", "DK");
    }

    List<Voice> voicesFor(Locale loc) {
        List<Voice> out = new ArrayList<Voice>();
        try {
            for (Voice v : tts.getVoices()) {
                if (v.getLocale() == null || !loc.getLanguage().equals(v.getLocale().getLanguage())) continue;
                if (v.isNetworkConnectionRequired() || v.getFeatures().contains("notInstalled")) continue;
                out.add(v);
            }
        } catch (Exception e) { /* nogle motorer understøtter ikke getVoices */ }
        return out;
    }

    /** Google navngiver ikke køn; "nmm" (dansk) og navne med "male" er mandestemmer. */
    Voice pickVoice(Locale loc, String gender) {
        List<Voice> vs = voicesFor(loc);
        if (vs.isEmpty()) return null;
        boolean wantMale = "mand".equals(gender);
        for (Voice v : vs) {
            String n = v.getName().toLowerCase(Locale.ROOT);
            boolean male = n.contains("nmm") || (n.contains("male") && !n.contains("female")) || n.contains("#m");
            if (male == wantMale) return v;
        }
        return null; // behold standardstemmen
    }

    String engineLabel() {
        try {
            String pkg = tts.getDefaultEngine();
            PackageManager pm = act.getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            return pm.getApplicationLabel(ai).toString();
        } catch (Exception e) { return ""; }
    }

    static String safe(String s, int max) {
        String t = s.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]+", "").trim();
        if (t.isEmpty()) t = tr("uden titel", "untitled");
        return t.length() > max ? t.substring(0, max).trim() : t;
    }

    static void deleteTree(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        f.delete();
    }

    void progress(double pct, String msg) {
        JSONObject o = new JSONObject();
        try { o.put("pct", pct); o.put("besked", msg); } catch (Exception e) { }
        send("progress", o);
    }

    void send(String type, JSONObject o) {
        try {
            if (o == null) o = new JSONObject();
            o.put("type", type);
        } catch (Exception e) { }
        final String js = "window.MonaLydbogCB&&window.MonaLydbogCB(" + o.toString() + ")";
        web.post(new Runnable() { public void run() { web.evaluateJavascript(js, null); } });
    }
}
