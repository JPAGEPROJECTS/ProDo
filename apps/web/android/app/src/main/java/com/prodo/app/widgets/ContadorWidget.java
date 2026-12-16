package com.prodo.app.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.widget.RemoteViews;
import com.prodo.app.R;
import org.json.JSONObject;

/** Widget "Pendientes": cuántas tareas hay hoy y cuántas vencidas. */
public class ContadorWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        JSONObject d = WidgetsDatos.leer(c);
        JSONObject conteo = d == null ? null : d.optJSONObject("conteo");
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_contador);
            v.setTextViewText(R.id.numero_hoy, String.valueOf(conteo == null ? 0 : conteo.optInt("hoy")));
            v.setTextViewText(R.id.numero_vencidas, String.valueOf(conteo == null ? 0 : conteo.optInt("vencidas")));
            v.setTextViewText(R.id.subtitulo, c.getString(
                WidgetsDatos.desactualizado(d) ? R.string.w_desactualizado : R.string.w_contador));
            v.setOnClickPendingIntent(R.id.raiz, WidgetsDatos.abrir(c, "vista=hoy", id * 10 + 3));
            m.updateAppWidget(id, v);
        }
    }

    static void actualizarTodos(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, ContadorWidget.class));
        if (ids.length > 0) new ContadorWidget().onUpdate(c, m, ids);
    }
}
