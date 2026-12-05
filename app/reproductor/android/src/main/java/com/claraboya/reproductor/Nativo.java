package com.claraboya.reproductor;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.audiofx.LoudnessEnhancer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;

import java.io.File;
import java.io.FileInputStream;

/**
 * El reproductor de Android. Lee el archivo directo del disco (sin cargarlo en memoria),
 * sigue sonando aunque cambies de herramienta o apagues la pantalla, y lo manejan
 * la página del Reproductor, la notificación y los auriculares.
 * Todo corre en el hilo principal.
 */
public class Nativo {
    public interface Escucha {
        void listo(boolean ok, long dur, String error);
        void evento(String ev);
    }

    final Context ctx;
    final Handler ui = new Handler(Looper.getMainLooper());
    MediaPlayer mp;
    LoudnessEnhancer le;
    FileInputStream fis;
    Escucha escucha;
    String src = "", titulo = "", sub = "";
    float vel = 1f, vol = 1f;
    boolean preparado;
    int gen = 0;

    Nativo(Context ctx) { this.ctx = ctx.getApplicationContext(); }

    void correr(Runnable r) { if (Looper.myLooper() == Looper.getMainLooper()) r.run(); else ui.post(r); }

    void soltar() {
        gen++;
        preparado = false;
        src = "";
        try { if (le != null) le.release(); } catch (Exception e) { /* nada */ }
        le = null;
        try { if (mp != null) { mp.reset(); mp.release(); } } catch (Exception e) { /* nada */ }
        mp = null;
        try { if (fis != null) fis.close(); } catch (Exception e) { /* nada */ }
        fis = null;
    }

    void cargar(final String s, final File archivo, final Uri uri, final Escucha e) {
        soltar();
        escucha = e;
        final int g = gen;
        try {
            mp = new MediaPlayer();
            mp.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
            mp.setWakeMode(ctx, PowerManager.PARTIAL_WAKE_LOCK);
            if (archivo != null) {
                fis = new FileInputStream(archivo);
                mp.setDataSource(fis.getFD());
            } else {
                mp.setDataSource(ctx, uri);
            }
            mp.setOnPreparedListener(p -> {
                if (g != gen) return;
                preparado = true;
                src = s;
                aplicarVolumen();
                if (escucha != null) escucha.listo(true, Math.max(0, p.getDuration()), null);
            });
            mp.setOnErrorListener((p, what, extra) -> {
                if (g != gen) return true;
                if (!preparado) { if (escucha != null) escucha.listo(false, 0, "error " + what + "/" + extra); soltar(); }
                else { avisar("error"); }
                return true;
            });
            mp.setOnCompletionListener(p -> { if (g == gen) avisar("fin"); });
            mp.setOnSeekCompleteListener(p -> { if (g == gen) avisar("salto"); });
            mp.prepareAsync();
        } catch (Exception ex) {
            soltar();
            if (e != null) e.listo(false, 0, String.valueOf(ex.getMessage()));
        }
    }

    void avisar(String ev) {
        if (escucha != null) escucha.evento(ev);
        PlayService.refrescar(ctx);
    }

    boolean activo() { return mp != null && preparado; }

    boolean sonando() {
        try { return activo() && mp.isPlaying(); } catch (Exception e) { return false; }
    }

    long pos() { try { return activo() ? mp.getCurrentPosition() : 0; } catch (Exception e) { return 0; } }

    long dur() { try { return activo() ? Math.max(0, mp.getDuration()) : 0; } catch (Exception e) { return 0; } }

    void play() {
        if (!activo()) return;
        try {
            if (Build.VERSION.SDK_INT >= 23 && vel != 1f) mp.setPlaybackParams(mp.getPlaybackParams().setSpeed(vel));
            mp.start();
        } catch (Exception e) { avisar("error"); return; }
        avisar("play");
    }

    void pausa() {
        try { if (sonando()) mp.pause(); } catch (Exception e) { /* nada */ }
        avisar("pausa");
    }

    void ir(long ms) {
        if (!activo()) return;
        try {
            if (Build.VERSION.SDK_INT >= 26) mp.seekTo(Math.max(0, ms), MediaPlayer.SEEK_PREVIOUS_SYNC);
            else mp.seekTo((int) Math.max(0, ms));
        } catch (Exception e) { /* nada */ }
    }

    void velocidad(float v) {
        vel = v;
        // Cambiar la velocidad con el reproductor en pausa lo hace arrancar: se aplica solo si está sonando.
        try { if (sonando() && Build.VERSION.SDK_INT >= 23) mp.setPlaybackParams(mp.getPlaybackParams().setSpeed(v)); } catch (Exception e) { /* nada */ }
    }

    void volumen(float g) { vol = g; aplicarVolumen(); }

    void aplicarVolumen() {
        try {
            if (mp == null) return;
            if (vol <= 1f) { if (le != null) le.setEnabled(false); return; }
            if (le == null) le = new LoudnessEnhancer(mp.getAudioSessionId());
            le.setTargetGain((int) Math.round(2000 * Math.log10(vol)));
            le.setEnabled(true);
        } catch (Exception e) { /* nada */ }
    }
}
