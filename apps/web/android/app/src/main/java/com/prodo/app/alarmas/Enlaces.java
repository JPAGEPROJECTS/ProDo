package com.prodo.app.alarmas;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;

/** Enlaces com.prodo.app://abrir?... que atiende la web (useEnlacesWidgets). */
final class Enlaces {
    private Enlaces() {}

    /** Abre la tarea (o la app si no hay tarea). accion puede ser "completar" o null. */
    static Intent abrir(Context ctx, String tareaId, String accion) {
        Uri.Builder b = new Uri.Builder().scheme("com.prodo.app").authority("abrir");
        if (tareaId != null && !tareaId.isEmpty()) {
            b.appendQueryParameter("tarea", tareaId);
            if (accion != null) b.appendQueryParameter("accion", accion);
        } else {
            b.appendQueryParameter("vista", "hoy");
        }
        return new Intent(Intent.ACTION_VIEW, b.build())
            .setPackage(ctx.getPackageName())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }
}
