package com.prodo.app.widgets;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.widget.ArrayAdapter;
import android.widget.ListView;
import android.widget.TextView;
import com.prodo.app.R;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Elige la tarea del widget "Tarea" (con las tareas del último snapshot de la app). */
public class TareaConfigActivity extends Activity {
    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        // Si se cierra sin elegir, el widget no se agrega
        setResult(RESULT_CANCELED);
        Bundle extras = getIntent().getExtras();
        if (extras != null) widgetId = extras.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        setContentView(R.layout.w_config);
        ((TextView) findViewById(R.id.titulo_config)).setText(R.string.w_elegir_tarea);
        TextView ayuda = findViewById(R.id.ayuda);
        ayuda.setText(R.string.w_elegir_tarea_ayuda);

        final List<String> ids = new ArrayList<>();
        List<String> nombres = new ArrayList<>();
        JSONObject d = WidgetsDatos.leer(this);
        JSONArray tareas = d == null ? null : d.optJSONArray("detalles");
        if (tareas != null) {
            for (int i = 0; i < tareas.length(); i++) {
                JSONObject t = tareas.optJSONObject(i);
                if (t == null || t.optBoolean("completada")) continue;
                String lista = t.optString("lista", "");
                ids.add(t.optString("id"));
                nombres.add(t.optString("titulo") + (lista.isEmpty() ? "" : "\n" + lista));
            }
        }
        if (ids.isEmpty()) ayuda.setText(R.string.w_sin_tareas);

        ListView lista = findViewById(R.id.grupos);
        lista.setAdapter(new ArrayAdapter<>(this, R.layout.w_config_tarea, nombres));
        lista.setOnItemClickListener((padre, vista, pos, idFila) -> {
            WidgetsDatos.prefs(this).edit().putString(TareaWidget.clave(widgetId), ids.get(pos)).apply();
            TareaWidget.actualizar(this, AppWidgetManager.getInstance(this), widgetId);
            setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
            finish();
        });
    }
}
