package com.prodo.app.alarmas;

import org.json.JSONException;
import org.json.JSONObject;

/** Un recordatorio programado en el equipo (lo manda la web con ProdoAlarmas.programar). */
public class Alarma {
    public String id;
    public String tareaId;
    public String titulo;
    public String cuerpo;
    public long cuando;
    public boolean pantallaCompleta;
    public int posponerMin;

    public static Alarma desdeJson(JSONObject o) {
        Alarma a = new Alarma();
        a.id = o.optString("id", "");
        a.tareaId = o.optString("tareaId", "");
        a.titulo = o.optString("titulo", "Recordatorio");
        a.cuerpo = o.optString("cuerpo", "");
        a.cuando = o.optLong("cuando", 0);
        a.pantallaCompleta = o.optBoolean("pantallaCompleta", true);
        a.posponerMin = Math.max(1, o.optInt("posponerMin", 10));
        return a;
    }

    public JSONObject aJson() {
        JSONObject o = new JSONObject();
        try {
            o.put("id", id);
            o.put("tareaId", tareaId);
            o.put("titulo", titulo);
            o.put("cuerpo", cuerpo);
            o.put("cuando", cuando);
            o.put("pantallaCompleta", pantallaCompleta);
            o.put("posponerMin", posponerMin);
        } catch (JSONException ignorado) {
            // No pasa con valores simples
        }
        return o;
    }

    public boolean tieneTarea() {
        return tareaId != null && !tareaId.isEmpty();
    }

    /** Código estable para los PendingIntent de esta alarma. */
    public int codigo() {
        return id.hashCode();
    }

    /**
     * Etiqueta de la notificación. Es la misma que usa el aviso del servidor (Firebase) para esa tarea,
     * así que si llegan los dos, uno reemplaza al otro en vez de salir doble.
     */
    public String etiqueta() {
        return tareaId == null || tareaId.isEmpty() ? "prodo-prueba" : "prodo-rec-" + tareaId;
    }
}
