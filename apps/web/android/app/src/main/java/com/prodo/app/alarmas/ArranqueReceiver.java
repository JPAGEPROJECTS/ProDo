package com.prodo.app.alarmas;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import com.prodo.app.widgets.HorarioReceiver;

/** Al reiniciar, actualizar la app o cambiar la hora, AlarmManager pierde las alarmas: se reprograman. */
public class ArranqueReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        AlarmasAlmacen.reprogramarTodas(ctx);
        HorarioReceiver.redibujar(ctx);
    }
}
