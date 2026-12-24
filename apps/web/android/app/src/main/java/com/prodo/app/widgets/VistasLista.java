package com.prodo.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;
import com.prodo.app.R;
import org.json.JSONArray;
import org.json.JSONObject;

/** Arma el widget de lista ("Hoy" o "Grupo"). grupoId null = Hoy. */
final class VistasLista {
    private VistasLista() {}

    static RemoteViews crear(Context c, int widgetId, String grupoId) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_lista);
        JSONObject d = WidgetsDatos.leer(c);

        // Adaptador de la lista (una URI distinta por widget para que no compartan datos)
        Intent servicio = new Intent(c, ListaServicio.class);
        servicio.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        if (grupoId != null) servicio.putExtra(ListaServicio.EXTRA_GRUPO, grupoId);
        servicio.setData(Uri.parse(servicio.toUri(Intent.URI_INTENT_SCHEME)));
        v.setRemoteAdapter(R.id.lista, servicio);
        v.setEmptyView(R.id.lista, R.id.vacio);
        v.setPendingIntentTemplate(R.id.lista, WidgetsDatos.plantillaLista(c, widgetId));

        JSONArray tareas = WidgetsDatos.tareas(d, grupoId);
        String subtitulo;
        if (grupoId == null) {
            v.setImageViewResource(R.id.icono, R.drawable.w_ic_sol);
            v.setTextViewText(R.id.titulo, c.getString(R.string.w_hoy));
            JSONObject conteo = d == null ? null : d.optJSONObject("conteo");
            int hoy = conteo == null ? 0 : conteo.optInt("hoy");
            int vencidas = conteo == null ? 0 : conteo.optInt("vencidas");
            subtitulo = WidgetsDatos.plural(hoy, "pendiente", "pendientes")
                + (vencidas > 0 ? " · " + WidgetsDatos.plural(vencidas, "vencida", "vencidas") : "");
            v.setTextViewText(R.id.vacio, c.getString(d == null ? R.string.w_sin_datos : R.string.w_vacio_hoy));
            v.setOnClickPendingIntent(R.id.cabecera, WidgetsDatos.abrir(c, "vista=hoy", widgetId * 10 + 1));
            v.setOnClickPendingIntent(R.id.boton_nueva, WidgetsDatos.abrir(c, "nueva=1", widgetId * 10 + 2));
        } else {
            JSONObject g = WidgetsDatos.grupo(d, grupoId);
            v.setImageViewResource(R.id.icono, R.drawable.w_ic_carpeta);
            v.setTextViewText(R.id.titulo, g == null ? c.getString(R.string.w_grupo) : g.optString("nombre"));
            subtitulo = WidgetsDatos.plural(tareas.length(), "pendiente", "pendientes");
            v.setTextViewText(R.id.vacio, c.getString(d == null ? R.string.w_sin_datos : R.string.w_vacio_grupo));
            String q = "grupo=" + Uri.encode(grupoId);
            v.setOnClickPendingIntent(R.id.cabecera, WidgetsDatos.abrir(c, q, widgetId * 10 + 1));
            v.setOnClickPendingIntent(R.id.boton_nueva, WidgetsDatos.abrir(c, "nueva=1&" + q, widgetId * 10 + 2));
        }
        if (d == null) subtitulo = "";
        else if (WidgetsDatos.desactualizado(d)) subtitulo = c.getString(R.string.w_desactualizado);
        v.setTextViewText(R.id.subtitulo, subtitulo);
        Tema tema = Tema.de(d);
        if (tema != null) {
            tema.tinte(v, R.id.fondo, "superficie");
            tema.tinte(v, R.id.borde, "linea");
            tema.tinte(v, R.id.icono, "acentoTexto");
            tema.texto(v, R.id.titulo, "texto");
            tema.texto(v, R.id.subtitulo, "tenue");
            tema.texto(v, R.id.vacio, "tenue");
            tema.tinte(v, R.id.boton_fondo, "acento");
            tema.tinte(v, R.id.boton_icono, "acentoTinta");
        }
        return v;
    }
}
