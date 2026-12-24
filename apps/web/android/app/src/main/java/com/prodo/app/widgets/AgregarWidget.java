package com.prodo.app.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import com.prodo.app.R;

/** Widget "Nueva tarea": abre ProDo directo en la hoja de tarea nueva. */
public class AgregarWidget extends AppWidgetProvider {
    private static void dibujar(Context c, AppWidgetManager m, int id) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_agregar);
        // En una sola celda solo cabe el botón
        Bundle o = m.getAppWidgetOptions(id);
        int ancho = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        v.setViewVisibility(R.id.etiqueta, ancho > 0 && ancho < 120 ? View.GONE : View.VISIBLE);
        v.setOnClickPendingIntent(R.id.raiz, WidgetsDatos.abrir(c, "nueva=1", id * 10 + 4));
        Tema tema = Tema.de(WidgetsDatos.leer(c));
        if (tema != null) {
            tema.tinte(v, R.id.fondo, "superficie");
            tema.tinte(v, R.id.borde, "linea");
            tema.tinte(v, R.id.boton_fondo, "acento");
            tema.tinte(v, R.id.boton_icono, "acentoTinta");
            tema.texto(v, R.id.etiqueta, "texto");
        }
        m.updateAppWidget(id, v);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) dibujar(c, m, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle opciones) {
        dibujar(c, m, id);
    }

    static void actualizarTodos(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, AgregarWidget.class))) dibujar(c, m, id);
    }
}
