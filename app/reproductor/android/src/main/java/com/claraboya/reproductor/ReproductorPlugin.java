package com.claraboya.reproductor;

import android.Manifest;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.UriPermission;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Parcelable;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Reproductor de Claraboya, parte Android.
 * Los archivos se nombran con un "src" que arma la página:
 *   rec:<archivo>  copia de algo que llegó desde otra app (WhatsApp, Telegram, Drive…)
 *   uri:content:…  un archivo del teléfono (biblioteca, carpeta elegida o archivo abierto)
 *   tmp:<archivo>  una conversión hecha en la página (WAV o MP3), en la caché
 * Todo lo que llega de la página se revisa acá antes de tocar un archivo.
 */
@CapacitorPlugin(
    name = "Reproductor",
    permissions = {
        @Permission(alias = "audio", strings = { "android.permission.READ_MEDIA_AUDIO" }),
        @Permission(alias = "audioViejo", strings = { Manifest.permission.READ_EXTERNAL_STORAGE }),
        @Permission(alias = "avisos", strings = { "android.permission.POST_NOTIFICATIONS" })
    }
)
public class ReproductorPlugin extends Plugin {
    static volatile ReproductorPlugin inst;
    static final long MAX_RECIBIDO = 600L * 1024 * 1024;   // lo que llega de otra app
    static final long MAX_COPIA = 150L * 1024 * 1024;      // más que esto no se carga en la página: lo toca Android
    static final String[] EXT = { "wav", "wave", "mp3", "opus", "ogg", "oga", "m4a", "m4b", "mp4", "aac", "flac", "amr", "awb",
        "3gp", "3ga", "wma", "asf", "aif", "aiff", "aifc", "caf", "au", "snd", "ape", "wv", "ac3", "eac3", "dts", "mka",
        "webm", "weba", "mp2", "mpa", "tta", "gsm", "alac", "ra", "rm", "voc", "w64", "rf64", "spx", "mid", "midi", "dsf", "dff" };

    final ExecutorService io = Executors.newFixedThreadPool(2);
    Nativo nat;
    final JSArray pendientes = new JSArray();
    volatile int copiando = 0;
    int pendientesFallados = 0;
    int nCopia = 0;

    @Override
    public void load() {
        inst = this;
        nat = new Nativo(getContext());
        if (getActivity() != null) tomarIntent(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        tomarIntent(intent);
    }

    @Override
    protected void handleOnDestroy() {
        nat.correr(nat::soltar);
        PlayService.parar(getContext());
        inst = null;
        io.shutdownNow();
    }

    void orden(String c) {
        JSObject o = new JSObject();
        o.put("c", c);
        notifyListeners("orden", o);
    }

    /* ---------------- lo que llega desde otra app ---------------- */

    File dirRecibidos() { File d = new File(getContext().getFilesDir(), "reproductor/recibidos"); d.mkdirs(); return d; }
    File dirTmp() { File d = new File(getContext().getCacheDir(), "reproductor"); d.mkdirs(); return d; }

    static String limpio(String n) {
        if (n == null) n = "";
        n = n.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        while (n.startsWith(".")) n = n.substring(1);
        if (n.length() > 110) {
            int p = n.lastIndexOf('.');
            String ext = p > 0 && n.length() - p <= 8 ? n.substring(p) : "";
            n = n.substring(0, 110 - ext.length()) + ext;
        }
        return n.isEmpty() ? "audio" : n;
    }

    void tomarIntent(Intent it) {
        if (it == null) return;
        if (it.getBooleanExtra("cb_reproductor", false)) {
            it.removeExtra("cb_reproductor");
            notifyListeners("abrir", new JSObject());
        }
        String a = it.getAction();
        final ArrayList<Uri> uris = new ArrayList<>();
        try {
            if (Intent.ACTION_VIEW.equals(a) && it.getData() != null) {
                // solo archivos: los links (claraboya://cliente, la vuelta del portal) son de app.js
                String sch = it.getData().getScheme();
                if ("content".equals(sch) || "file".equals(sch)) uris.add(it.getData());
            } else if (Intent.ACTION_SEND.equals(a)) {
                Parcelable p = it.getParcelableExtra(Intent.EXTRA_STREAM);
                if (p instanceof Uri) uris.add((Uri) p);
                else if (it.getClipData() != null && it.getClipData().getItemCount() > 0) uris.add(it.getClipData().getItemAt(0).getUri());
            } else if (Intent.ACTION_SEND_MULTIPLE.equals(a)) {
                ArrayList<Parcelable> l = it.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (l != null) for (Parcelable p : l) if (p instanceof Uri) uris.add((Uri) p);
            }
        } catch (Exception e) { /* nada */ }
        for (int k = uris.size() - 1; k >= 0; k--) if (uris.get(k) == null) uris.remove(k);
        if (uris.isEmpty()) return;
        if (uris.size() > 50) uris.subList(50, uris.size()).clear();
        // que no se vuelva a procesar si la actividad se recrea
        it.setAction(Intent.ACTION_MAIN);
        it.setData(null);
        it.removeExtra(Intent.EXTRA_STREAM);
        copiando++;
        JSObject av = new JSObject();
        av.put("n", uris.size());
        notifyListeners("recibiendo", av);
        io.execute(() -> {
            int fallas = 0;
            JSArray nuevos = new JSArray();
            for (Uri u : uris) {
                try {
                    String sch = u.getScheme();
                    if (!"content".equals(sch) && !"file".equals(sch)) { fallas++; continue; }
                    if (u.getAuthority() != null && u.getAuthority().startsWith(getContext().getPackageName())) { fallas++; continue; }
                    String[] m = meta(u);
                    File dst = new File(dirRecibidos(), System.currentTimeMillis() + "_" + m[0]);
                    long n = copiar(getContext().getContentResolver().openInputStream(u), new FileOutputStream(dst), MAX_RECIBIDO);
                    if (n <= 0) { dst.delete(); fallas++; continue; }
                    JSObject o = new JSObject();
                    o.put("src", "rec:" + dst.getName());
                    o.put("name", m[0]);
                    o.put("size", n);
                    nuevos.put(o);
                } catch (Exception e) { fallas++; }
            }
            synchronized (pendientes) {
                for (int i = 0; i < nuevos.length(); i++) { try { pendientes.put(nuevos.get(i)); } catch (Exception e) { /* nada */ } }
                pendientesFallados += fallas;
                copiando--;
            }
            notifyListeners("llegaron", new JSObject());
        });
    }

    @PluginMethod
    public void hayRecibidos(PluginCall call) {
        JSObject r = new JSObject();
        synchronized (pendientes) {
            r.put("n", pendientes.length());
            r.put("copiando", copiando > 0);
        }
        call.resolve(r);
    }

    @PluginMethod
    public void tomarRecibidos(PluginCall call) {
        JSObject r = new JSObject();
        synchronized (pendientes) {
            JSArray copia = new JSArray();
            for (int i = 0; i < pendientes.length(); i++) { try { copia.put(pendientes.get(i)); } catch (Exception e) { /* nada */ } }
            r.put("items", copia);
            r.put("fallas", pendientesFallados);
            r.put("copiando", copiando > 0);
            while (pendientes.length() > 0) pendientes.remove(0);
            pendientesFallados = 0;
        }
        call.resolve(r);
    }

    @PluginMethod
    public void listarRecibidos(PluginCall call) {
        JSArray a = new JSArray();
        File[] fs = dirRecibidos().listFiles();
        if (fs != null) for (File f : fs) {
            if (!f.isFile()) continue;
            JSObject o = new JSObject();
            String n = f.getName();
            int us = n.indexOf('_');
            o.put("src", "rec:" + n);
            o.put("name", us > 0 && us < 18 ? n.substring(us + 1) : n);
            o.put("size", f.length());
            o.put("mtime", f.lastModified());
            a.put(o);
        }
        JSObject r = new JSObject();
        r.put("items", a);
        call.resolve(r);
    }

    @PluginMethod
    public void borrarRecibido(PluginCall call) {
        String src = call.getString("src", "");
        File f = src.startsWith("rec:") ? archivo(src) : null;
        JSObject r = new JSObject();
        if (f != null && nat.activo() && src.equals(nat.src)) nat.correr(nat::soltar);
        r.put("ok", f != null && f.isFile() && f.delete());
        call.resolve(r);
    }

    /* ---------------- archivos ---------------- */

    /** rec: y tmp: → el archivo, solo si queda adentro de su carpeta. */
    File archivo(String src) {
        if (src == null) return null;
        File dir;
        String n;
        if (src.startsWith("rec:")) { dir = dirRecibidos(); n = src.substring(4); }
        else if (src.startsWith("tmp:")) { dir = new File(dirTmp(), "conv"); n = src.substring(4); }
        else return null;
        if (n.isEmpty() || n.length() > 140 || n.contains("/") || n.contains("\\") || n.startsWith(".")) return null;
        try {
            File f = new File(dir, n);
            if (!f.getCanonicalPath().startsWith(dir.getCanonicalPath() + File.separator)) return null;
            return f;
        } catch (Exception e) { return null; }
    }

    Uri uriDe(String src) {
        if (src == null || src.length() > 4096 || !src.startsWith("uri:")) return null;
        Uri u = Uri.parse(src.substring(4));
        if (!"content".equals(u.getScheme())) return null;
        if (u.getAuthority() != null && u.getAuthority().startsWith(getContext().getPackageName())) return null;
        return u;
    }

    InputStream abrir(String src) throws Exception {
        File f = archivo(src);
        if (f != null) { if (!f.isFile()) throw new Exception("no existe"); return new FileInputStream(f); }
        Uri u = uriDe(src);
        if (u == null) throw new Exception("src");
        InputStream in = getContext().getContentResolver().openInputStream(u);
        if (in == null) throw new Exception("sin datos");
        return in;
    }

    long tamano(String src) {
        File f = archivo(src);
        if (f != null) return f.isFile() ? f.length() : -1;
        Uri u = uriDe(src);
        if (u == null) return -1;
        try (AssetFileDescriptor a = getContext().getContentResolver().openAssetFileDescriptor(u, "r")) {
            if (a != null) {
                long l = a.getLength();
                if (l < 0) l = a.getParcelFileDescriptor().getStatSize();
                if (l > 0) return l;
            }
        } catch (Exception e) { /* nada */ }
        try { long l = Long.parseLong(meta(u)[1]); return l > 0 ? l : -1; } catch (Exception e) { return -1; }
    }

    String[] meta(Uri u) {
        String name = null;
        long size = -1;
        try (Cursor c = getContext().getContentResolver().query(u, new String[]{ OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (i >= 0) name = c.getString(i);
                int j = c.getColumnIndex(OpenableColumns.SIZE);
                if (j >= 0 && !c.isNull(j)) size = c.getLong(j);
            }
        } catch (Exception e) { /* nada */ }
        if (name == null) name = u.getLastPathSegment();
        return new String[]{ limpio(name), String.valueOf(size) };
    }

    static long copiar(InputStream in, OutputStream out, long max) throws Exception {
        if (in == null) throw new Exception("sin datos");
        byte[] buf = new byte[256 * 1024];
        long tot = 0;
        try {
            int r;
            while ((r = in.read(buf)) > 0) {
                tot += r;
                if (tot > max) throw new Exception("muy grande");
                out.write(buf, 0, r);
            }
        } finally {
            try { in.close(); } catch (Exception e) { /* nada */ }
            try { out.close(); } catch (Exception e) { /* nada */ }
        }
        return tot;
    }

    static void saltar(InputStream in, long n) throws Exception {
        while (n > 0) {
            long k = in.skip(n);
            if (k <= 0) { if (in.read() < 0) return; k = 1; }
            n -= k;
        }
    }

    /**
     * Prepara un archivo para la página: tamaño, los primeros 64 KB (para reconocer el formato)
     * y, si no es enorme, una ruta que la página puede leer entera.
     */
    @PluginMethod
    public void preparar(PluginCall call) {
        final String src = call.getString("src", "");
        io.execute(() -> {
            JSObject r = new JSObject();
            try {
                long size = tamano(src);
                byte[] cab = new byte[65536];
                int got = 0;
                try (InputStream in = abrir(src)) {
                    int k;
                    while (got < cab.length && (k = in.read(cab, got, cab.length - got)) > 0) got += k;
                }
                if (size <= 0 && got < cab.length) size = got;
                r.put("ok", true);
                r.put("size", size);
                r.put("head", Base64.encodeToString(cab, 0, got, Base64.NO_WRAP));
                File f = archivo(src);
                if (f != null) r.put("path", f.getAbsolutePath());
                else if (size > 0 && size <= MAX_COPIA) {
                    // copia en la caché para que la página la lea (solo queda la última)
                    File dir = new File(dirTmp(), "copias");
                    dir.mkdirs();
                    File[] viejas = dir.listFiles();
                    if (viejas != null) for (File v : viejas) v.delete();
                    File dst = new File(dir, "actual-" + (++nCopia) + ".bin");
                    copiar(abrir(src), new FileOutputStream(dst), MAX_COPIA);
                    r.put("path", dst.getAbsolutePath());
                }
            } catch (Exception e) {
                r.put("ok", false);
                r.put("error", String.valueOf(e.getMessage()));
            }
            call.resolve(r);
        });
    }

    /** Hasta 4 MB del archivo desde "off", en base64 (para la forma de onda de los WAV enormes). */
    @PluginMethod
    public void leer(PluginCall call) {
        final String src = call.getString("src", "");
        final long off = Math.max(0, largo(call, "off", 0L));
        final int len = (int) Math.max(0, Math.min(4L * 1024 * 1024, largo(call, "len", 0L)));
        io.execute(() -> {
            JSObject r = new JSObject();
            try (InputStream in = abrir(src)) {
                saltar(in, off);
                byte[] b = new byte[len];
                int got = 0, k;
                while (got < len && (k = in.read(b, got, len - got)) > 0) got += k;
                r.put("b64", Base64.encodeToString(b, 0, got, Base64.NO_WRAP));
            } catch (Exception e) {
                r.put("b64", "");
            }
            call.resolve(r);
        });
    }

    /** La página manda una conversión (WAV o MP3) de a pedazos: queda como tmp:<nombre>. */
    @PluginMethod
    public void escribirTemporal(PluginCall call) {
        String nombre = limpio(call.getString("nombre", "audio"));
        String b64 = call.getString("b64", "");
        boolean nuevo = Boolean.TRUE.equals(call.getBoolean("nuevo", false));
        if (b64 == null || b64.length() > 4_000_000) { call.reject("pedazo"); return; }
        File dir = new File(dirTmp(), "conv");
        dir.mkdirs();
        if (nuevo) {
            File[] viejos = dir.listFiles();
            long lim = System.currentTimeMillis() - 6 * 3600 * 1000L;
            if (viejos != null) for (File v : viejos) if (v.getName().equals(nombre) || v.lastModified() < lim) v.delete();
        }
        File f = new File(dir, nombre);
        try (OutputStream out = new FileOutputStream(f, !nuevo)) {
            out.write(Base64.decode(b64, Base64.NO_WRAP));
            if (f.length() > 1500L * 1024 * 1024) throw new Exception("grande");
            JSObject r = new JSObject();
            r.put("src", "tmp:" + nombre);
            call.resolve(r);
        } catch (Exception e) {
            f.delete();
            call.reject("No se pudo guardar la conversión");
        }
    }

    /** Comparte o guarda en Descargas/Claraboya un archivo tal cual está (original o conversión). */
    @PluginMethod
    public void compartir(PluginCall call) {
        final String src = call.getString("src", "");
        final String nombre = limpio(call.getString("nombre", "audio"));
        String m = call.getString("mime", "");
        final String mime = m != null && m.matches("^[a-z]{2,12}/[a-z0-9.+*-]{1,40}$") ? m : "audio/*";
        final boolean guardar = "guardar".equals(call.getString("modo", "compartir"));
        io.execute(() -> {
            try {
                if (guardar) { call.resolve(guardarEnDescargas(src, nombre, mime)); return; }
                File dir = new File(getContext().getCacheDir(), "compartir");
                dir.mkdirs();
                File[] viejos = dir.listFiles();
                if (viejos != null) for (File v : viejos) v.delete();
                File dst = new File(dir, nombre);
                copiar(abrir(src), new FileOutputStream(dst), 1500L * 1024 * 1024);
                final Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", dst);
                getActivity().runOnUiThread(() -> {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType(mime);
                    i.putExtra(Intent.EXTRA_STREAM, uri);
                    i.setClipData(ClipData.newRawUri("", uri));
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    getActivity().startActivity(Intent.createChooser(i, "Compartir"));
                });
                JSObject r = new JSObject();
                r.put("ok", true);
                call.resolve(r);
            } catch (Exception e) {
                JSObject r = new JSObject();
                r.put("ok", false);
                call.resolve(r);
            }
        });
    }

    JSObject guardarEnDescargas(String src, String nombre, String mime) throws Exception {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, nombre);
            v.put(MediaStore.Downloads.MIME_TYPE, mime);
            v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Claraboya");
            Uri uri = ctx.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new Exception("sin lugar");
            copiar(abrir(src), ctx.getContentResolver().openOutputStream(uri), 1500L * 1024 * 1024);
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Claraboya");
            if (!dir.exists() && !dir.mkdirs()) dir = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            File f = new File(dir, nombre);
            copiar(abrir(src), new FileOutputStream(f), 1500L * 1024 * 1024);
            MediaScannerConnection.scanFile(ctx, new String[]{ f.getAbsolutePath() }, new String[]{ mime }, null);
        }
        JSObject r = new JSObject();
        r.put("ok", true);
        r.put("mensaje", "Guardado en Descargas/Claraboya: " + nombre);
        return r;
    }

    /* ---------------- abrir archivos ---------------- */

    @PluginMethod
    public void elegirArchivos(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{ "audio/*", "application/ogg", "application/octet-stream", "video/3gpp", "video/webm", "video/x-matroska", "video/x-ms-asf" });
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        startActivityForResult(call, i, "archivosElegidos");
    }

    @ActivityCallback
    private void archivosElegidos(PluginCall call, ActivityResult res) {
        final ArrayList<Uri> uris = new ArrayList<>();
        Intent data = res.getData();
        if (res.getResultCode() == android.app.Activity.RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                ClipData cd = data.getClipData();
                for (int i = 0; i < cd.getItemCount() && i < 500; i++) uris.add(cd.getItemAt(i).getUri());
            } else if (data.getData() != null) uris.add(data.getData());
        }
        io.execute(() -> {
            JSArray a = new JSArray();
            for (Uri u : uris) {
                try {
                    try { getContext().getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception e) { /* nada */ }
                    String[] m = meta(u);
                    JSObject o = new JSObject();
                    o.put("src", "uri:" + u);
                    o.put("name", m[0]);
                    o.put("size", Long.parseLong(m[1]));
                    a.put(o);
                } catch (Exception e) { /* nada */ }
            }
            JSObject r = new JSObject();
            r.put("items", a);
            call.resolve(r);
        });
    }

    /* ---------------- biblioteca ---------------- */

    String aliasAudio() { return Build.VERSION.SDK_INT >= 33 ? "audio" : "audioViejo"; }

    @PluginMethod
    public void biblioteca(PluginCall call) {
        if (getPermissionState(aliasAudio()) != PermissionState.GRANTED) {
            if (Boolean.TRUE.equals(call.getBoolean("pedir", false))) { requestPermissionForAlias(aliasAudio(), call, "permisoBiblioteca"); return; }
            JSObject r = new JSObject();
            r.put("ok", false);
            r.put("permiso", false);
            call.resolve(r);
            return;
        }
        io.execute(() -> leerBiblioteca(call));
    }

    @PermissionCallback
    private void permisoBiblioteca(PluginCall call) {
        if (getPermissionState(aliasAudio()) == PermissionState.GRANTED) { io.execute(() -> leerBiblioteca(call)); return; }
        JSObject r = new JSObject();
        r.put("ok", false);
        r.put("permiso", false);
        r.put("deNuevo", getActivity() != null && getActivity().shouldShowRequestPermissionRationale(
            Build.VERSION.SDK_INT >= 33 ? "android.permission.READ_MEDIA_AUDIO" : Manifest.permission.READ_EXTERNAL_STORAGE));
        call.resolve(r);
    }

    @PluginMethod
    public void tienePermisoBiblioteca(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ok", getPermissionState(aliasAudio()) == PermissionState.GRANTED);
        call.resolve(r);
    }

    static String str(Cursor c, int i) {
        try { String s = c.getString(i); return s == null ? "" : s; } catch (Exception e) { return ""; }
    }

    void leerBiblioteca(PluginCall call) {
        JSArray a = new JSArray();
        boolean bucket = Build.VERSION.SDK_INT >= 29;
        String colCarpeta = bucket ? "bucket_display_name" : MediaStore.Audio.Media.DATA;
        try (Cursor c = getContext().getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                new String[]{ MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST,
                    MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.DISPLAY_NAME,
                    MediaStore.Audio.Media.SIZE, MediaStore.Audio.Media.DATE_ADDED, colCarpeta },
                null, null, MediaStore.Audio.Media.DATE_ADDED + " DESC")) {
            int n = 0;
            while (c != null && c.moveToNext() && n++ < 20000) {
                JSObject o = new JSObject();
                o.put("src", "uri:" + Uri.withAppendedPath(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, String.valueOf(c.getLong(0))));
                o.put("title", str(c, 1));
                String ar = str(c, 2);
                o.put("artist", "<unknown>".equals(ar) ? "" : ar);
                o.put("album", str(c, 3));
                o.put("dur", c.isNull(4) ? 0 : c.getLong(4));
                o.put("name", str(c, 5));
                o.put("size", c.isNull(6) ? 0 : c.getLong(6));
                o.put("added", c.isNull(7) ? 0 : c.getLong(7));
                String fo = str(c, 8);
                if (!bucket && fo.contains("/")) {
                    String p = fo.substring(0, fo.lastIndexOf('/'));
                    fo = p.substring(p.lastIndexOf('/') + 1);
                }
                o.put("folder", fo);
                a.put(o);
            }
            JSObject r = new JSObject();
            r.put("ok", true);
            r.put("items", a);
            call.resolve(r);
        } catch (Exception e) {
            JSObject r = new JSObject();
            r.put("ok", false);
            r.put("permiso", true);
            call.resolve(r);
        }
    }

    @PluginMethod
    public void abrirAjustes(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception e) { /* nada */ }
        call.resolve();
    }

    @PluginMethod
    public void pedirAvisos(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("avisos") != PermissionState.GRANTED) {
            requestPermissionForAlias("avisos", call, "permisoAvisos");
            return;
        }
        call.resolve();
    }

    @PermissionCallback
    private void permisoAvisos(PluginCall call) { call.resolve(); }

    /* ---------------- avisos del portal de clientes (AvisosJob) ---------------- */

    @PluginMethod
    public void avisosEstado(PluginCall call) {
        JSObject r = new JSObject();
        r.put("activo", AvisosJob.activo(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void avisosActivar(PluginCall call) {
        String s = call.getString("sesion", "");
        if (s == null || !s.matches("[A-Za-z0-9_-]{10,2000}\\.[A-Za-z0-9_-]{43}")) { call.reject("sesion"); return; }
        AvisosJob.activar(getContext().getApplicationContext(), s);
        call.resolve();
    }

    @PluginMethod
    public void avisosApagar(PluginCall call) {
        AvisosJob.apagar(getContext().getApplicationContext());
        call.resolve();
    }

    /* ---------------- carpetas ---------------- */

    ArrayList<Uri> arboles() {
        ArrayList<Uri> l = new ArrayList<>();
        for (UriPermission up : getContext().getContentResolver().getPersistedUriPermissions()) {
            try {
                Uri u = up.getUri();
                boolean arbol = Build.VERSION.SDK_INT >= 24 ? DocumentsContract.isTreeUri(u) : u.getPath() != null && u.getPath().startsWith("/tree/");
                if (arbol) l.add(u);
            } catch (Exception e) { /* nada */ }
        }
        return l;
    }

    String nombreDoc(Uri arbol, String id) {
        try (Cursor c = getContext().getContentResolver().query(DocumentsContract.buildDocumentUriUsingTree(arbol, id),
                new String[]{ DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return str(c, 0);
        } catch (Exception e) { /* nada */ }
        return "Carpeta";
    }

    @PluginMethod
    public void agregarCarpeta(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        if (Build.VERSION.SDK_INT >= 26) {
            // arranca en la carpeta de WhatsApp: ahí están las notas de voz, que no aparecen en la biblioteca
            i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, Uri.parse(
                "content://com.android.externalstorage.documents/document/primary%3AAndroid%2Fmedia%2Fcom.whatsapp%2FWhatsApp%2FMedia"));
        }
        startActivityForResult(call, i, "carpetaElegida");
    }

    @ActivityCallback
    private void carpetaElegida(PluginCall call, ActivityResult res) {
        JSObject r = new JSObject();
        Intent data = res.getData();
        if (res.getResultCode() != android.app.Activity.RESULT_OK || data == null || data.getData() == null) { r.put("ok", false); call.resolve(r); return; }
        try {
            getContext().getContentResolver().takePersistableUriPermission(data.getData(), Intent.FLAG_GRANT_READ_URI_PERMISSION);
            r.put("ok", true);
            r.put("uri", data.getData().toString());
        } catch (Exception e) { r.put("ok", false); }
        call.resolve(r);
    }

    @PluginMethod
    public void carpetas(PluginCall call) {
        io.execute(() -> {
            JSArray a = new JSArray();
            for (Uri t : arboles()) {
                try {
                    JSObject o = new JSObject();
                    o.put("uri", t.toString());
                    o.put("name", nombreDoc(t, DocumentsContract.getTreeDocumentId(t)));
                    a.put(o);
                } catch (Exception e) { /* nada */ }
            }
            JSObject r = new JSObject();
            r.put("items", a);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void quitarCarpeta(PluginCall call) {
        try {
            Uri t = Uri.parse(call.getString("uri", ""));
            for (Uri x : arboles()) if (x.equals(t)) getContext().getContentResolver().releasePersistableUriPermission(t, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception e) { /* nada */ }
        call.resolve();
    }

    static boolean pareceAudio(String nombre, String mime) {
        if (mime != null && (mime.startsWith("audio/") || mime.equals("application/ogg"))) return true;
        if (nombre == null) return false;
        int d = nombre.lastIndexOf('.');
        if (d < 0) return false;
        String e = nombre.substring(d + 1).toLowerCase(Locale.ROOT);
        for (String x : EXT) if (x.equals(e)) return true;
        return false;
    }

    @PluginMethod
    public void listarCarpeta(PluginCall call) {
        final String arbol = call.getString("uri", "");
        final String idIn = call.getString("id", "");
        io.execute(() -> {
            JSObject r = new JSObject();
            try {
                if (arbol.length() > 2048 || idIn.length() > 2048) throw new Exception("largo");
                Uri t = Uri.parse(arbol);
                if (!arboles().contains(t)) throw new Exception("sin permiso");
                String id = idIn.isEmpty() ? DocumentsContract.getTreeDocumentId(t) : idIn;
                JSArray dirs = new JSArray(), files = new JSArray();
                try (Cursor c = getContext().getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(t, id),
                        new String[]{ DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                            DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE,
                            DocumentsContract.Document.COLUMN_LAST_MODIFIED }, null, null, null)) {
                    int n = 0;
                    while (c != null && c.moveToNext() && n++ < 20000) {
                        String did = str(c, 0), nombre = str(c, 1), mime = str(c, 2);
                        if (nombre.startsWith(".")) continue;
                        JSObject o = new JSObject();
                        o.put("name", nombre);
                        if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) { o.put("id", did); dirs.put(o); }
                        else if (pareceAudio(nombre, mime)) {
                            o.put("src", "uri:" + DocumentsContract.buildDocumentUriUsingTree(t, did));
                            o.put("size", c.isNull(3) ? 0 : c.getLong(3));
                            o.put("mtime", c.isNull(4) ? 0 : c.getLong(4));
                            files.put(o);
                        }
                    }
                }
                r.put("ok", true);
                r.put("name", nombreDoc(t, id));
                r.put("dirs", dirs);
                r.put("files", files);
            } catch (Exception e) {
                r.put("ok", false);
            }
            call.resolve(r);
        });
    }

    /* ---------------- reproductor nativo ---------------- */

    void eventoNativo(String ev) {
        JSObject o = new JSObject();
        o.put("ev", ev);
        o.put("pos", nat.pos());
        o.put("dur", nat.dur());
        o.put("sonando", nat.sonando());
        notifyListeners("nativo", o);
    }

    @PluginMethod
    public void nCargar(PluginCall call) {
        final String src = call.getString("src", "");
        final File f = archivo(src);
        final Uri u = f == null ? uriDe(src) : null;
        if (f == null && u == null) { JSObject r = new JSObject(); r.put("ok", false); call.resolve(r); return; }
        nat.correr(() -> nat.cargar(src, f, u, new Nativo.Escucha() {
            @Override public void listo(boolean ok, long dur, String error) {
                JSObject r = new JSObject();
                r.put("ok", ok);
                r.put("dur", dur);
                if (error != null) r.put("error", error);
                call.resolve(r);
            }
            @Override public void evento(String ev) { eventoNativo(ev); }
        }));
    }

    @PluginMethod public void nPlay(PluginCall call) { PlayService.propio = true; nat.correr(nat::play); call.resolve(); }
    @PluginMethod public void nPausa(PluginCall call) { nat.correr(nat::pausa); call.resolve(); }
    @PluginMethod public void nIr(PluginCall call) { final long ms = largo(call, "ms", 0L); nat.correr(() -> nat.ir(ms)); call.resolve(); }
    @PluginMethod public void nVelocidad(PluginCall call) { final float v = (float) Math.min(4, Math.max(0.25, decimal(call, "v", 1.0))); nat.correr(() -> nat.velocidad(v)); call.resolve(); }
    @PluginMethod public void nVolumen(PluginCall call) { final float g = (float) Math.min(4, Math.max(1, decimal(call, "g", 1.0))); nat.correr(() -> nat.volumen(g)); call.resolve(); }

    @PluginMethod
    public void nParar(PluginCall call) {
        nat.correr(() -> {
            nat.soltar();
            if (PlayService.propio) { PlayService.propio = false; PlayService.parar(getContext()); }
            call.resolve();
        });
    }

    @PluginMethod
    public void nEstado(PluginCall call) {
        nat.correr(() -> {
            JSObject r = new JSObject();
            r.put("activo", nat.activo());
            r.put("src", nat.src);
            r.put("pos", nat.pos());
            r.put("dur", nat.dur());
            r.put("sonando", nat.sonando());
            r.put("vel", nat.vel);
            call.resolve(r);
        });
    }

    /* ---------------- notificación ---------------- */

    @PluginMethod
    public void estado(PluginCall call) {
        PlayService.titulo = trunc(call.getString("titulo", ""));
        PlayService.sub = trunc(call.getString("sub", ""));
        PlayService.propio = Boolean.TRUE.equals(call.getBoolean("propio", false));
        PlayService.sonando = Boolean.TRUE.equals(call.getBoolean("sonando", false));
        PlayService.pos = Math.max(0, largo(call, "pos", 0L));
        PlayService.dur = Math.max(0, largo(call, "dur", 0L));
        PlayService.vel = (float) Math.min(4, Math.max(0.25, decimal(call, "vel", 1.0)));
        PlayService.hayAnterior = Boolean.TRUE.equals(call.getBoolean("anterior", true));
        PlayService.haySiguiente = Boolean.TRUE.equals(call.getBoolean("siguiente", true));
        final Context ctx = getContext();
        nat.correr(() -> PlayService.refrescar(ctx));
        call.resolve();
    }

    @PluginMethod
    public void cerrarAviso(PluginCall call) {
        PlayService.parar(getContext());
        call.resolve();
    }

    /* Capacitor solo devuelve getLong si el número llegó como Long: un número chico de la página llega como
       Integer y getLong daba el valor por defecto (0). Por eso cada salto iba al principio. Acá se acepta cualquier número. */
    static long largo(PluginCall call, String k, long def) {
        Object v = call.getData().opt(k);
        return v instanceof Number ? ((Number) v).longValue() : def;
    }

    static double decimal(PluginCall call, String k, double def) {
        Object v = call.getData().opt(k);
        return v instanceof Number ? ((Number) v).doubleValue() : def;
    }

    static String trunc(String s) { return s == null ? "" : s.length() > 200 ? s.substring(0, 200) : s; }
}
