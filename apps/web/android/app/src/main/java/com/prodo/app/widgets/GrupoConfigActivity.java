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

/** Elige el grupo del widget "Grupo" (con los grupos del último snapshot de la app). */
public class GrupoConfigActivity extends Activity {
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

        final List<String> ids = new ArrayList<>();
        List<String> nombres = new ArrayList<>();
        JSONObject d = WidgetsDatos.leer(this);
        JSONArray grupos = d == null ? null : d.optJSONArray("grupos");
        if (grupos != null) {
            for (int i = 0; i < grupos.length(); i++) {
                JSONObject g = grupos.optJSONObject(i);
                if (g == null) continue;
                ids.add(g.optString("id"));
                nombres.add(g.optString("nombre"));
            }
        }
        if (ids.isEmpty()) ((TextView) findViewById(R.id.ayuda)).setText(R.string.w_sin_grupos);

        ListView lista = findViewById(R.id.grupos);
        lista.setAdapter(new ArrayAdapter<>(this, R.layout.w_config_item, nombres));
        lista.setOnItemClickListener((padre, vista, pos, idFila) -> {
            WidgetsDatos.prefs(this).edit().putString(GrupoWidget.clave(widgetId), ids.get(pos)).apply();
            GrupoWidget.actualizar(this, AppWidgetManager.getInstance(this), widgetId);
            setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
            finish();
        });
    }
}
