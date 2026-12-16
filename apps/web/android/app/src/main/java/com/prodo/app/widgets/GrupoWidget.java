package com.prodo.app.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import com.prodo.app.R;

/** Widget "Grupo": tareas pendientes del grupo elegido en GrupoConfigActivity. */
public class GrupoWidget extends AppWidgetProvider {
    static String clave(int widgetId) {
        return "grupo_" + widgetId;
    }

    static String grupoDe(Context c, int widgetId) {
        return WidgetsDatos.prefs(c).getString(clave(widgetId), null);
    }

    static void actualizar(Context c, AppWidgetManager m, int id) {
        String grupo = grupoDe(c, id);
        // Sin grupo elegido todavía (se configura al agregarlo): no se dibuja nada
        if (grupo == null) return;
        m.updateAppWidget(id, VistasLista.crear(c, id, grupo));
        m.notifyAppWidgetViewDataChanged(id, R.id.lista);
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
        int[] ids = m.getAppWidgetIds(new ComponentName(c, GrupoWidget.class));
        for (int id : ids) actualizar(c, m, id);
    }
}
