package com.prodo.app.alarmas;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.text.format.DateFormat;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.prodo.app.R;
import java.util.Date;

/** Recordatorio a pantalla completa: se muestra sobre la pantalla de bloqueo y suena hasta que respondas. */
public class AlarmaActivity extends Activity {
    private static final long DURACION_SONIDO_MS = 60_000;
    private static final long PATRON[] = { 0, 700, 500, 700, 1200 };

    private final Handler reloj = new Handler(Looper.getMainLooper());
    private MediaPlayer reproductor;
    private Vibrator vibrador;
    private Alarma alarma;

    private final Runnable actualizarHora = new Runnable() {
        @Override
        public void run() {
            TextView hora = findViewById(R.id.a_hora);
            if (hora != null) hora.setText(DateFormat.getTimeFormat(AlarmaActivity.this).format(new Date()));
            reloj.postDelayed(this, 15_000);
        }
    };

    private final Runnable callar = this::detenerSonido;

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        mostrarSobreBloqueo();
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.a_alarma);

        View raiz = findViewById(R.id.a_raiz);
        ViewCompat.setOnApplyWindowInsetsListener(raiz, (v, insets) -> {
            Insets s = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            int base = Math.round(24 * getResources().getDisplayMetrics().density);
            v.setPadding(base + s.left, base + s.top, base + s.right, base + s.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        findViewById(R.id.a_completar).setOnClickListener(v -> abrirEnApp("completar"));
        findViewById(R.id.a_posponer).setOnClickListener(v -> {
            if (alarma != null) AlarmasAlmacen.posponer(this, alarma.id);
            terminar();
        });
        findViewById(R.id.a_abrir).setOnClickListener(v -> abrirEnApp(null));
        findViewById(R.id.a_descartar).setOnClickListener(v -> terminar());

        cargar(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        // Otra alarma mientras esta está abierta: se muestra la nueva
        super.onNewIntent(intent);
        setIntent(intent);
        cargar(intent);
    }

    private void cargar(Intent intent) {
        alarma = AlarmasAlmacen.buscar(this, intent.getStringExtra(AlarmaReceiver.EXTRA_ID));
        if (alarma == null) {
            finish();
            return;
        }
        // La pantalla ya avisa: se quita la notificación para que no suene dos veces
        NotificationManagerCompat.from(this).cancel(alarma.etiqueta(), 0);

        ((TextView) findViewById(R.id.a_titulo)).setText(alarma.titulo);
        TextView cuerpo = findViewById(R.id.a_cuerpo);
        cuerpo.setText(alarma.cuerpo);
        cuerpo.setVisibility(alarma.cuerpo.isEmpty() ? View.GONE : View.VISIBLE);
        ((TextView) findViewById(R.id.a_posponer_texto)).setText("Posponer " + alarma.posponerMin + " min");
        int conTarea = alarma.tieneTarea() ? View.VISIBLE : View.GONE;
        findViewById(R.id.a_completar).setVisibility(conTarea);
        findViewById(R.id.a_abrir).setVisibility(conTarea);

        reloj.removeCallbacks(actualizarHora);
        reloj.post(actualizarHora);
        sonar();
    }

    private void mostrarSobreBloqueo() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void sonar() {
        detenerSonido();
        Uri tono = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (tono == null) tono = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        try {
            reproductor = new MediaPlayer();
            reproductor.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            reproductor.setDataSource(this, tono);
            reproductor.setLooping(true);
            reproductor.prepare();
            reproductor.start();
        } catch (Exception e) {
            // Sin tono disponible: queda la vibración
            liberarReproductor();
        }
        vibrador = obtenerVibrador();
        if (vibrador != null && vibrador.hasVibrator()) {
            vibrador.vibrate(VibrationEffect.createWaveform(PATRON, 0),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        }
        reloj.removeCallbacks(callar);
        reloj.postDelayed(callar, DURACION_SONIDO_MS);
    }

    private Vibrator obtenerVibrador() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager vm = getSystemService(VibratorManager.class);
            return vm != null ? vm.getDefaultVibrator() : null;
        }
        return (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
    }

    private void detenerSonido() {
        liberarReproductor();
        if (vibrador != null) vibrador.cancel();
        vibrador = null;
    }

    private void liberarReproductor() {
        if (reproductor == null) return;
        try {
            reproductor.stop();
        } catch (IllegalStateException ignorado) {
            // Ya estaba detenido
        }
        reproductor.release();
        reproductor = null;
    }

    /** Abre la tarea en la app; si el teléfono está bloqueado, primero pide desbloquear. */
    private void abrirEnApp(String accion) {
        if (alarma == null || !alarma.tieneTarea()) {
            terminar();
            return;
        }
        detenerSonido();
        Intent destino = Enlaces.abrir(this, alarma.tareaId, accion);
        KeyguardManager km = getSystemService(KeyguardManager.class);
        if (km != null && km.isKeyguardLocked()) {
            km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    startActivity(destino);
                    terminar();
                }
            });
        } else {
            startActivity(destino);
            terminar();
        }
    }

    private void terminar() {
        detenerSonido();
        if (alarma != null) NotificationManagerCompat.from(this).cancel(alarma.etiqueta(), 0);
        finish();
    }

    @Override
    protected void onDestroy() {
        reloj.removeCallbacksAndMessages(null);
        detenerSonido();
        super.onDestroy();
    }
}
