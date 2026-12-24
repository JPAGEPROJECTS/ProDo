package com.prodo.app.widgets;

import android.graphics.Color;
import android.widget.RemoteViews;
import org.json.JSONObject;

/** Colores del tema de la app (llegan en el snapshot; ver temaWidget en lib/widgets.ts). */
final class Tema {
    final int superficie, linea, texto, tenue, acento, acentoTinta, acentoTexto, casillaBorde, casillaFondo;

    private Tema(JSONObject t) {
        superficie = color(t, "superficie");
        linea = color(t, "linea");
        texto = color(t, "texto");
        tenue = color(t, "tenue");
        acento = color(t, "acento");
        acentoTinta = color(t, "acentoTinta");
        acentoTexto = color(t, "acentoTexto");
        casillaBorde = color(t, "casillaBorde");
        casillaFondo = color(t, "casillaFondo");
    }

    private static int color(JSONObject t, String clave) {
        return Color.parseColor(t.optString(clave));
    }

    /** null si no hay tema: se quedan los colores del XML. */
    static Tema de(JSONObject snapshot) {
        JSONObject t = snapshot == null ? null : snapshot.optJSONObject("tema");
        if (t == null) return null;
        try {
            return new Tema(t);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    static void tenir(RemoteViews v, int id, int color) {
        v.setInt(id, "setColorFilter", color);
    }
}
