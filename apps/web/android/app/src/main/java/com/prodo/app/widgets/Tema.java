package com.prodo.app.widgets;

import android.graphics.Color;
import android.os.Build;
import android.widget.RemoteViews;
import org.json.JSONObject;

/**
 * Colores del tema de la app (llegan en el snapshot; ver temaWidget en lib/widgets.ts).
 * Con el tema "Sistema" viene también la paleta de noche, que Android 12+ cambia solo.
 * Con "Oscuro de noche" viene "horario": dentro de la franja manda su paleta.
 */
final class Tema {
    private static final String[] CLAVES = {
        "superficie", "superficie2", "linea", "texto", "texto2", "tenue", "acento", "acentoTinta",
        "acentoTexto", "vencida", "casillaBorde", "casillaFondo"
    };

    private final JSONObject dia;
    private final JSONObject noche;

    private Tema(JSONObject dia, JSONObject noche) {
        this.dia = dia;
        this.noche = noche;
    }

    private static boolean completa(JSONObject t) {
        if (t == null) return false;
        for (String k : CLAVES) {
            if (!t.optString(k).matches("#[0-9a-fA-F]{8}")) return false;
        }
        return true;
    }

    /** null si no hay tema: se quedan los colores del XML. */
    static Tema de(JSONObject snapshot) {
        JSONObject t = snapshot == null ? null : snapshot.optJSONObject("tema");
        if (!completa(t)) return null;
        JSONObject horario = t.optJSONObject("horario");
        if (horario != null && HorarioNocturno.activoAhora(horario.optString("desde"), horario.optString("hasta"))) {
            JSONObject oscura = horario.optJSONObject("paleta");
            if (completa(oscura)) return new Tema(oscura, null);
        }
        JSONObject noche = t.optJSONObject("noche");
        return new Tema(t, completa(noche) ? noche : null);
    }

    private static int color(JSONObject t, String clave) {
        return Color.parseColor(t.optString(clave));
    }

    private void poner(RemoteViews v, int id, String metodo, String clave) {
        if (noche != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            v.setColorInt(id, metodo, color(dia, clave), color(noche, clave));
        } else {
            v.setInt(id, metodo, color(dia, clave));
        }
    }

    void texto(RemoteViews v, int id, String clave) {
        poner(v, id, "setTextColor", clave);
    }

    void tinte(RemoteViews v, int id, String clave) {
        poner(v, id, "setColorFilter", clave);
    }

    static void tenir(RemoteViews v, int id, int color) {
        v.setInt(id, "setColorFilter", color);
    }
}
