package com.prodo.app.alarmas;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.prodo.app.R;

/** Suena la alarma: publica la notificación (y la pantalla completa) o pospone desde la notificación. */
public class AlarmaReceiver extends BroadcastReceiver {
    public static final String ACCION_DISPARAR = "com.prodo.app.alarmas.DISPARAR";
    public static final String ACCION_POSPONER = "com.prodo.app.alarmas.POSPONER";
    public static final String EXTRA_ID = "id";

    static final String CANAL_ALARMAS = "prodo_alarmas";
    static final String CANAL_RECORDATORIOS = "prodo_recordatorios";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String id = intent.getStringExtra(EXTRA_ID);
        if (ACCION_POSPONER.equals(intent.getAction())) {
            Alarma a = AlarmasAlmacen.buscar(ctx, id);
            if (a != null) NotificationManagerCompat.from(ctx).cancel(a.etiqueta(), 0);
            AlarmasAlmacen.posponer(ctx, id);
            return;
        }
        if (!ACCION_DISPARAR.equals(intent.getAction())) return;
        Alarma a = AlarmasAlmacen.buscar(ctx, id);
        if (a == null) return;
        mostrar(ctx, a);
    }

    static void crearCanales(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel alarmas = new NotificationChannel(
            CANAL_ALARMAS, "Alarmas de recordatorios", NotificationManager.IMPORTANCE_HIGH);
        alarmas.setDescription("Recordatorios que se abren en pantalla completa y suenan como alarma");
        Uri sonido = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (sonido == null) sonido = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        alarmas.setSound(sonido, new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build());
        alarmas.enableVibration(true);
        alarmas.setVibrationPattern(new long[] { 0, 600, 400, 600 });
        alarmas.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        alarmas.setBypassDnd(false);
        nm.createNotificationChannel(alarmas);

        NotificationChannel normales = new NotificationChannel(
            CANAL_RECORDATORIOS, "Recordatorios", NotificationManager.IMPORTANCE_HIGH);
        normales.setDescription("Recordatorios de tus tareas");
        normales.enableVibration(true);
        normales.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(normales);
    }

    static void mostrar(Context ctx, Alarma a) {
        crearCanales(ctx);
        int codigo = a.codigo();
        PendingIntent abrir = PendingIntent.getActivity(
            ctx, codigo, Enlaces.abrir(ctx, a.tareaId, null),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder b = new NotificationCompat.Builder(
                ctx, a.pantallaCompleta ? CANAL_ALARMAS : CANAL_RECORDATORIOS)
            .setSmallIcon(R.drawable.a_ic_campana)
            .setColor(0xFFD4F25A)
            .setContentTitle(a.titulo)
            .setContentText(a.cuerpo.isEmpty() ? "Recordatorio de ProDo" : a.cuerpo)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(a.cuerpo))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(a.pantallaCompleta ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(abrir)
            .setAutoCancel(true);

        if (a.tieneTarea()) {
            PendingIntent completar = PendingIntent.getActivity(
                ctx, codigo * 31 + 1, Enlaces.abrir(ctx, a.tareaId, "completar"),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            b.addAction(R.drawable.a_ic_check, "Completar", completar);
        }
        Intent posponer = new Intent(ctx, AlarmaReceiver.class)
            .setAction(ACCION_POSPONER)
            .setData(Uri.parse("prodo-posponer://" + Uri.encode(a.id)))
            .putExtra(EXTRA_ID, a.id);
        PendingIntent piPosponer = PendingIntent.getBroadcast(
            ctx, codigo * 31 + 2, posponer, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        b.addAction(R.drawable.a_ic_reloj, "Posponer " + a.posponerMin + " min", piPosponer);

        if (a.pantallaCompleta) {
            Intent pantalla = new Intent(ctx, AlarmaActivity.class)
                .putExtra(EXTRA_ID, a.id)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
            PendingIntent piPantalla = PendingIntent.getActivity(
                ctx, codigo * 31 + 3, pantalla, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            b.setFullScreenIntent(piPantalla, true);
        }

        try {
            NotificationManagerCompat.from(ctx).notify(a.etiqueta(), 0, b.build());
        } catch (SecurityException sinPermiso) {
            // Sin permiso de notificaciones: al menos se intenta abrir la pantalla completa
            if (a.pantallaCompleta && Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                ctx.startActivity(new Intent(ctx, AlarmaActivity.class)
                    .putExtra(EXTRA_ID, a.id)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            }
        }
    }
}
