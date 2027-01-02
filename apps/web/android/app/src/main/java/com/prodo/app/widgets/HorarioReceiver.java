package com.prodo.app.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

/** Redibuja los widgets al empezar y terminar "Oscuro de noche" (alarma inexacta). */
public class HorarioReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        redibujar(c);
    }

    /** Redibuja todo y deja programado el siguiente cambio (también tras reiniciar). */
    public static void redibujar(Context c) {
        WidgetsDatos.refrescarTodo(c);
        programar(c);
    }

    static void programar(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent aviso = PendingIntent.getBroadcast(c, 0, new Intent(c, HorarioReceiver.class),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        JSONObject d = WidgetsDatos.leer(c);
        JSONObject t = d == null ? null : d.optJSONObject("tema");
        JSONObject h = t == null ? null : t.optJSONObject("horario");
        long cuando = h == null ? -1
            : HorarioNocturno.proximoCambio(System.currentTimeMillis(), h.optString("desde"), h.optString("hasta"));
        if (cuando < 0) am.cancel(aviso);
        else am.setAndAllowWhileIdle(AlarmManager.RTC, cuando, aviso);
    }
}
