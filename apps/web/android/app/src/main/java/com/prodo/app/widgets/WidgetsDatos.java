package com.prodo.app.widgets;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import com.prodo.app.MainActivity;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Datos compartidos por los widgets. La web (lib/widgets.ts) guarda aquí un snapshot JSON:
 * { dia, hoy: [tarea], conteo: { hoy, vencidas }, grupos: [{ id, nombre, tareas: [tarea] }] }
 * con tarea = { id, titulo, fecha, vencida }, y detalles: [tarea + { lista, completada, bloques }]
 * (bloques null = la app todavía no cargó el contenido). Los widgets solo leen y abren la app.
 */
public final class WidgetsDatos {
    static final String PREFS = "prodo_widgets";
    private static final String CLAVE = "snapshot";
    private static final String ESQUEMA = "com.prodo.app://abrir?";

    private WidgetsDatos() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Snapshot guardado o null si la app todavía no envió nada. */
    static JSONObject leer(Context c) {
        String s = prefs(c).getString(CLAVE, null);
        if (s == null) return null;
        try {
            return new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    /** Lo llama el plugin: guarda el snapshot y redibuja todos los widgets. */
    static void guardar(Context c, String json) {
        prefs(c).edit().putString(CLAVE, json).apply();
        refrescarTodo(c);
        HorarioReceiver.programar(c);
    }

    /** true si el snapshot es de otro día (la app no se abrió hoy). */
    static boolean desactualizado(JSONObject d) {
        String hoy = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        return d != null && !hoy.equals(d.optString("dia"));
    }

    static JSONObject grupo(JSONObject d, String id) {
        if (d == null || id == null) return null;
        JSONArray grupos = d.optJSONArray("grupos");
        if (grupos == null) return null;
        for (int i = 0; i < grupos.length(); i++) {
            JSONObject g = grupos.optJSONObject(i);
            if (g != null && id.equals(g.optString("id"))) return g;
        }
        return null;
    }

    static JSONObject tarea(JSONObject d, String id) {
        JSONArray l = d == null ? null : d.optJSONArray("detalles");
        if (l == null || id == null) return null;
        for (int i = 0; i < l.length(); i++) {
            JSONObject t = l.optJSONObject(i);
            if (t != null && id.equals(t.optString("id"))) return t;
        }
        return null;
    }

    /** Tareas de la lista: las de Hoy o las de un grupo. */
    static JSONArray tareas(JSONObject d, String grupoId) {
        if (d == null) return new JSONArray();
        JSONArray l;
        if (grupoId == null) {
            l = d.optJSONArray("hoy");
        } else {
            JSONObject g = grupo(d, grupoId);
            l = g == null ? null : g.optJSONArray("tareas");
        }
        return l == null ? new JSONArray() : l;
    }

    static String plural(int n, String uno, String varios) {
        return n + " " + (n == 1 ? uno : varios);
    }

    /** Abre ProDo con com.prodo.app://abrir?<consulta> (lo maneja lib/widgets.ts en la app). */
    static PendingIntent abrir(Context c, String consulta, int codigo) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(ESQUEMA + consulta));
        i.setClass(c, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(
            c, codigo, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Plantilla para los ítems de las listas: cada ítem completa la URI con su tarea. */
    static PendingIntent plantillaLista(Context c, int codigo) {
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setClass(c, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(
            c, codigo, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
    }

    static Intent llenarTarea(String tareaId) {
        return new Intent().setData(Uri.parse(ESQUEMA + "tarea=" + Uri.encode(tareaId)));
    }

    /** Al cerrar sesión: se borra lo que muestran los widgets, la sesión y las marcas pendientes. */
    static void limpiar(Context c) {
        prefs(c).edit().remove(CLAVE).remove(Marcas.SESION).remove("marcas").apply();
        refrescarTodo(c);
    }

    static void refrescarTodo(Context c) {
        HoyWidget.actualizarTodos(c);
        GrupoWidget.actualizarTodos(c);
        ContadorWidget.actualizarTodos(c);
        AgregarWidget.actualizarTodos(c);
        TareaWidget.actualizarTodos(c);
    }
}
