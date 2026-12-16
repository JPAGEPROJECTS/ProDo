package com.prodo.app.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import com.prodo.app.R;

/** Widget "Hoy": tareas de hoy (por fecha y de Mi día) y vencidas. */
public class HoyWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) m.updateAppWidget(id, VistasLista.crear(c, id, null));
        m.notifyAppWidgetViewDataChanged(ids, R.id.lista);
    }

    static void actualizarTodos(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, HoyWidget.class));
        if (ids.length > 0) new HoyWidget().onUpdate(c, m, ids);
    }
}
