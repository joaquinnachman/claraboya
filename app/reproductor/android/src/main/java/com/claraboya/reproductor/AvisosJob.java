package com.claraboya.reproductor;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;

/**
 * Avisos del portal de clientes con la app cerrada: cada una hora, con internet, pregunta al servidor si hay algo nuevo
 * y muestra una notificación. Solo si se activaron en el portal; al salir del portal se apaga y se borra la sesión de acá.
 */
public class AvisosJob extends JobService {
    static final int JOB = 7421;
    static final String PREFS = "cb_avisos", CANAL = "portal";
    // Esta dirección sigue andando aunque la web tenga dominio propio (sitio.mjs): no hace falta cambiarla.
    static final String DIRECCION = "https://claraboyaestudio.netlify.app/api/portal/avisos";
    static final int MAX = 256 * 1024;
    private volatile Thread hilo;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    static boolean activo(Context c) { return prefs(c).getString("sesion", null) != null; }

    static void activar(Context c, String sesion) {
        SharedPreferences p = prefs(c);
        boolean ya = p.getString("sesion", null) != null;
        SharedPreferences.Editor e = p.edit().putString("sesion", sesion);
        if (!ya) e.remove("vistos");   // la primera vez se toma nota de lo que hay, sin avisar de lo viejo
        e.apply();
        programar(c);
    }

    static void apagar(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js != null) js.cancel(JOB);
        prefs(c).edit().clear().apply();
    }

    static void programar(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == JOB) return;
        js.schedule(new JobInfo.Builder(JOB, new ComponentName(c, AvisosJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(60L * 60 * 1000)
                .setPersisted(true)
                .build());
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final Context c = getApplicationContext();
        if (!activo(c)) { apagar(c); return false; }
        hilo = new Thread(() -> {
            boolean otraVez = false;
            try { revisar(c); } catch (Exception e) { otraVez = false; /* se prueba en la próxima vuelta */ }
            jobFinished(params, otraVez);
        }, "cb-avisos");
        hilo.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        Thread h = hilo;
        if (h != null) h.interrupt();
        return false;
    }

    private void revisar(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        String sesion = p.getString("sesion", null);
        if (sesion == null) return;
        HttpURLConnection con = (HttpURLConnection) new URL(DIRECCION).openConnection();
        String texto;
        try {
            con.setConnectTimeout(12000);
            con.setReadTimeout(15000);
            con.setInstanceFollowRedirects(false);
            con.setRequestProperty("Authorization", "Bearer " + sesion);
            int estado = con.getResponseCode();
            if (estado == 401) { apagar(c); return; }   // venció la sesión: se vuelve a activar al entrar
            if (estado != 200) return;
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            try (InputStream in = con.getInputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) {
                    b.write(buf, 0, n);
                    if (b.size() > MAX) return;
                }
            }
            texto = b.toString("UTF-8");
        } finally { con.disconnect(); }

        JSONArray l = new JSONObject(texto).getJSONArray("avisos");
        Set<String> antes = p.getStringSet("vistos", null), ahora = new HashSet<>();
        int mostrados = 0;
        for (int i = 0; i < l.length(); i++) {
            JSONObject a = l.getJSONObject(i);
            String id = a.optString("id", "");
            if (id.isEmpty()) continue;
            ahora.add(id);
            if (antes == null || antes.contains(id) || mostrados >= 4) continue;
            mostrar(c, id, a.optString("titulo", "Claraboya"), a.optString("texto", ""));
            mostrados++;
        }
        if (!activo(c)) return;   // se apagó mientras tanto
        p.edit().putStringSet("vistos", ahora).apply();
    }

    private static String corto(String s, int n) { return s.length() > n ? s.substring(0, n) : s; }

    @SuppressWarnings("deprecation")
    private void mostrar(Context c, String id, String titulo, String texto) {
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CANAL, "Portal de clientes", NotificationManager.IMPORTANCE_DEFAULT));
        int hash = id.hashCode();
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("claraboya://cliente?aviso=" + Integer.toHexString(hash)));
        i.setPackage(c.getPackageName());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CANAL) : new Notification.Builder(c);
        String t = corto(texto, 240);
        b.setSmallIcon(R.drawable.cb_rep_notif)
                .setContentTitle(corto(titulo, 120))
                .setContentText(t)
                .setStyle(new Notification.BigTextStyle().bigText(t))
                .setAutoCancel(true)
                .setColor(0xFF551112)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(PendingIntent.getActivity(c, hash, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        try { nm.notify("portal", hash, b.build()); } catch (Exception e) { /* sin permiso de notificaciones */ }
    }
}
