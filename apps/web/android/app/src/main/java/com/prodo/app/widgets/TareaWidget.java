package com.prodo.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import com.prodo.app.R;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** Widget "Tarea": el contenido (bloques) de la tarea elegida en TareaConfigActivity. */
public class TareaWidget extends AppWidgetProvider {
    static final String ACCION_MARCAR = "com.prodo.app.widgets.MARCAR";
    // De uno en uno: con varios toques seguidos gana el último
    private static final ExecutorService ENVIOS = Executors.newSingleThreadExecutor();

    @Override
    public void onReceive(Context c, Intent i) {
        if (!ACCION_MARCAR.equals(i.getAction())) {
            super.onReceive(c, i);
            return;
        }
        String tarea = i.getStringExtra("tarea");
        String bloque = i.getStringExtra("bloque");
        // Las filas que no son casillas no traen datos
        if (tarea == null || bloque == null) return;
        Marcas.anotar(c, tarea, bloque, i.getBooleanExtra("marcado", true));
        refrescarFilas(c);
        final PendingResult pendiente = goAsync();
        final Context app = c.getApplicationContext();
        ENVIOS.execute(() -> {
            try {
                Marcas.enviar(app, bloque);
                refrescarFilas(app);
            } finally {
                pendiente.finish();
            }
        });
    }

    private static void refrescarFilas(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        m.notifyAppWidgetViewDataChanged(m.getAppWidgetIds(new ComponentName(c, TareaWidget.class)), R.id.bloques);
    }

    static String clave(int widgetId) {
        return "tarea_" + widgetId;
    }

    static void actualizar(Context c, AppWidgetManager m, int id) {
        String tareaId = WidgetsDatos.prefs(c).getString(clave(id), null);
        // Sin tarea elegida todavía (se configura al agregarlo): no se dibuja nada
        if (tareaId == null) return;
        JSONObject d = WidgetsDatos.leer(c);
        JSONObject t = WidgetsDatos.tarea(d, tareaId);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_tarea);

        Intent servicio = new Intent(c, TareaServicio.class);
        servicio.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        servicio.putExtra(TareaServicio.EXTRA_TAREA, tareaId);
        servicio.setData(Uri.parse(servicio.toUri(Intent.URI_INTENT_SCHEME)));
        v.setRemoteAdapter(R.id.bloques, servicio);
        v.setEmptyView(R.id.bloques, R.id.vacio);
        Intent marcar = new Intent(c, TareaWidget.class).setAction(ACCION_MARCAR);
        v.setPendingIntentTemplate(R.id.bloques, PendingIntent.getBroadcast(
            c, id * 10 + 6, marcar, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE));

        String titulo = c.getString(R.string.w_tarea);
        String subtitulo = "";
        int vacio = R.string.w_sin_datos;
        boolean completada = false;
        if (t != null) {
            titulo = t.optString("titulo");
            completada = t.optBoolean("completada");
            String fecha = completada ? c.getString(R.string.w_completada) : t.optString("fecha", "");
            String lista = t.optString("lista", "");
            subtitulo = fecha.isEmpty() || lista.isEmpty() ? fecha + lista : fecha + " · " + lista;
            if (WidgetsDatos.desactualizado(d)) subtitulo = c.getString(R.string.w_desactualizado);
            vacio = t.isNull("bloques") ? R.string.w_tarea_sin_cargar : R.string.w_tarea_sin_contenido;
        } else if (d != null) {
            vacio = R.string.w_tarea_no_esta;
        }
        v.setTextViewText(R.id.titulo, titulo);
        v.setTextViewText(R.id.subtitulo, subtitulo);
        v.setTextViewText(R.id.vacio, c.getString(vacio));
        v.setImageViewResource(R.id.icono, completada ? R.drawable.w_ic_marcado : R.drawable.w_ic_circulo);

        // Colores del tema y acento elegidos en la app
        Tema tema = Tema.de(d);
        if (tema != null) {
            Tema.tenir(v, R.id.fondo, tema.superficie);
            Tema.tenir(v, R.id.borde, tema.linea);
            Tema.tenir(v, R.id.icono, completada ? tema.acentoTexto : tema.casillaBorde);
            v.setTextColor(R.id.titulo, tema.texto);
            v.setTextColor(R.id.subtitulo, tema.tenue);
            v.setTextColor(R.id.vacio, tema.tenue);
        }
        v.setViewVisibility(R.id.borde, View.VISIBLE);

        String enlace = "tarea=" + Uri.encode(tareaId);
        v.setOnClickPendingIntent(R.id.cabecera, WidgetsDatos.abrir(c, enlace, id * 10 + 5));
        v.setOnClickPendingIntent(R.id.vacio, WidgetsDatos.abrir(c, enlace, id * 10 + 5));
        m.updateAppWidget(id, v);
        m.notifyAppWidgetViewDataChanged(id, R.id.bloques);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) actualizar(c, m, id);
    }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = WidgetsDatos.prefs(c).edit();
        for (int id : ids) e.remove(clave(id));
        e.apply();
    }

    static void actualizarTodos(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, TareaWidget.class))) actualizar(c, m, id);
    }
}
