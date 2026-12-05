package com.claraboya.reproductor;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;

/**
 * Controles del Reproductor en la notificación, la pantalla bloqueada y los auriculares,
 * y lo que mantiene viva la reproducción con la pantalla apagada.
 *
 * Foco de audio: solo lo pide cuando suena el reproductor de Android (propio = true).
 * Cuando suena el de la página, el WebView pide el foco por su cuenta; si el servicio
 * también lo pidiera, Android se lo sacaría a la página y el audio se pausaría al instante.
 */
public class PlayService extends Service {
    static final String CANAL = "reproductor";
    static final int ID = 4107;

    /** Lo último que avisó la página (o el reproductor nativo). */
    static String titulo = "", sub = "";
    static boolean sonando, propio, hayAnterior = true, haySiguiente = true;
    static long pos, dur;
    static float vel = 1f;
    static volatile PlayService inst;

    MediaSession ms;
    NotificationManager nm;
    AudioManager am;
    boolean primerPlano, foco, pausadoPorFoco;

    final BroadcastReceiver auriculares = new BroadcastReceiver() {
        public void onReceive(Context c, Intent i) { if (sonando) orden("pausa"); }
    };

    final AudioManager.OnAudioFocusChangeListener escuchaFoco = f -> {
        if (!propio) { foco = false; return; }
        if (f == AudioManager.AUDIOFOCUS_LOSS) { foco = false; pausadoPorFoco = false; if (sonando) orden("pausa"); }
        else if (f == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT || f == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            if (sonando) { pausadoPorFoco = true; orden("pausa"); }
        } else if (f == AudioManager.AUDIOFOCUS_GAIN) {
            foco = true;
            if (pausadoPorFoco) { pausadoPorFoco = false; orden("play"); }
        }
    };

    /** Actualiza la notificación con el estado actual; si hace falta, arranca el servicio. */
    static void refrescar(Context ctx) {
        ReproductorPlugin p = ReproductorPlugin.inst;
        if (propio && p != null && p.nat != null) {
            Nativo n = p.nat;
            sonando = n.sonando(); pos = n.pos(); dur = n.dur(); vel = n.vel;
        }
        PlayService s = inst;
        if (s != null) { s.actualizar(); return; }
        if (!sonando) return;
        try {
            Intent i = new Intent(ctx, PlayService.class);
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
        } catch (Exception e) { /* Android no deja arrancarlo desde atrás: la música sigue igual */ }
    }

    static void parar(Context ctx) {
        sonando = false;
        try { ctx.stopService(new Intent(ctx, PlayService.class)); } catch (Exception e) { /* nada */ }
    }

    /** Lo que se toca en la notificación o los auriculares. */
    void orden(String c) {
        ReproductorPlugin p = ReproductorPlugin.inst;
        if (propio && p != null && p.nat != null && p.nat.activo()) {
            // el reproductor nativo se maneja acá mismo, aunque la página del Reproductor no esté abierta
            if (c.equals("pausa")) { p.nat.pausa(); return; }
            if (c.equals("play")) { p.nat.play(); return; }
            if (c.equals("alternar")) { if (p.nat.sonando()) p.nat.pausa(); else p.nat.play(); return; }
            if (c.startsWith("ir:")) { try { p.nat.ir(Long.parseLong(c.substring(3))); } catch (Exception e) { /* nada */ } return; }
            if (c.equals("adelantar")) { p.nat.ir(p.nat.pos() + 10000); return; }
            if (c.equals("atrasar")) { p.nat.ir(Math.max(0, p.nat.pos() - 10000)); return; }
        }
        if (p != null) p.orden(c);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        inst = this;
        nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        am = (AudioManager) getSystemService(AUDIO_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CANAL, "Reproductor", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            ch.setSound(null, null);
            nm.createNotificationChannel(ch);
        }
        ms = new MediaSession(this, "ClaraboyaReproductor");
        ms.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { orden("play"); }
            @Override public void onPause() { orden("pausa"); }
            @Override public void onSkipToNext() { orden("siguiente"); }
            @Override public void onSkipToPrevious() { orden("anterior"); }
            @Override public void onStop() { orden("pausa"); }
            @Override public void onSeekTo(long p) { orden("ir:" + p); }
            @Override public void onFastForward() { orden("adelantar"); }
            @Override public void onRewind() { orden("atrasar"); }
        });
        ms.setSessionActivity(abrirApp());
        ms.setActive(true);
        registerReceiver(auriculares, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
    }

    PendingIntent abrirApp() {
        Intent i = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (i == null) i = new Intent();
        i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        i.putExtra("cb_reproductor", true);
        return PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    PendingIntent accion(String a, int rc) {
        Intent i = new Intent(this, PlayService.class).setAction(a);
        return PendingIntent.getService(this, rc, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        String a = i == null ? null : i.getAction();
        if (a == null) actualizar();
        else if (a.equals("cerrar")) { if (!sonando) stopSelf(); }
        else orden(a);
        return START_NOT_STICKY;
    }

    void actualizar() {
        MediaMetadata.Builder mb = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, titulo)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, sub);
        if (dur > 0) mb.putLong(MediaMetadata.METADATA_KEY_DURATION, dur);
        ms.setMetadata(mb.build());
        long acciones = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_STOP | PlaybackState.ACTION_FAST_FORWARD | PlaybackState.ACTION_REWIND;
        if (hayAnterior) acciones |= PlaybackState.ACTION_SKIP_TO_PREVIOUS;
        if (haySiguiente) acciones |= PlaybackState.ACTION_SKIP_TO_NEXT;
        ms.setPlaybackState(new PlaybackState.Builder().setActions(acciones)
                .setState(sonando ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, pos, sonando ? vel : 0f).build());

        Notification n = armar();
        if (sonando) {
            if (propio && !foco) {
                foco = am.requestAudioFocus(escuchaFoco, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
            } else if (!propio && foco) {
                try { am.abandonAudioFocus(escuchaFoco); } catch (Exception e) { /* nada */ }
                foco = false;
            }
            pausadoPorFoco = false;
            try { startForeground(ID, n); primerPlano = true; } catch (Exception e) { try { nm.notify(ID, n); } catch (Exception x) { /* nada */ } }
        } else {
            if (primerPlano) {
                if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_DETACH); else stopForeground(false);
                primerPlano = false;
            }
            try { nm.notify(ID, n); } catch (Exception e) { /* nada */ }
        }
    }

    @SuppressWarnings("deprecation")
    Notification armar() {
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CANAL) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.cb_rep_notif)
                .setContentTitle(titulo.isEmpty() ? "Reproductor de Claraboya" : titulo)
                .setContentText(sub)
                .setContentIntent(abrirApp())
                .setDeleteIntent(accion("cerrar", 4))
                .setOngoing(sonando)
                .setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setColor(0xFF551112)
                .addAction(R.drawable.cb_rep_ant, "Anterior", accion("anterior", 1))
                .addAction(sonando ? R.drawable.cb_rep_pausa : R.drawable.cb_rep_play, sonando ? "Pausa" : "Reproducir", accion("alternar", 2))
                .addAction(R.drawable.cb_rep_sig, "Siguiente", accion("siguiente", 3))
                .setStyle(new Notification.MediaStyle().setMediaSession(ms.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_LOW);
        return b.build();
    }

    @Override
    public void onTaskRemoved(Intent root) {
        // se cerró la app desde recientes: se corta todo
        ReproductorPlugin p = ReproductorPlugin.inst;
        if (p != null && p.nat != null) p.nat.correr(p.nat::soltar);
        stopSelf();
        super.onTaskRemoved(root);
    }

    @Override
    public void onDestroy() {
        inst = null;
        try { unregisterReceiver(auriculares); } catch (Exception e) { /* nada */ }
        try { am.abandonAudioFocus(escuchaFoco); } catch (Exception e) { /* nada */ }
        try { ms.setActive(false); ms.release(); } catch (Exception e) { /* nada */ }
        try { stopForeground(true); nm.cancel(ID); } catch (Exception e) { /* nada */ }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) { return null; }
}
