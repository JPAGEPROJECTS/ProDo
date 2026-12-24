package com.prodo.app.widgets;

import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import com.prodo.app.R;
import org.json.JSONArray;
import org.json.JSONObject;

/** Da las filas de las listas de los widgets "Hoy" y "Grupo". */
public class ListaServicio extends RemoteViewsService {
    static final String EXTRA_GRUPO = "grupo";

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Fabrica(getApplicationContext(), intent.getStringExtra(EXTRA_GRUPO));
    }

    private static class Fabrica implements RemoteViewsFactory {
        private final Context c;
        private final String grupoId;
        private JSONArray tareas = new JSONArray();
        private Tema tema;

        Fabrica(Context c, String grupoId) {
            this.c = c;
            this.grupoId = grupoId;
        }

        @Override public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            JSONObject d = WidgetsDatos.leer(c);
            tareas = WidgetsDatos.tareas(d, grupoId);
            tema = Tema.de(d);
        }

        @Override public void onDestroy() {}

        @Override
        public int getCount() {
            return tareas.length();
        }

        @Override
        public RemoteViews getViewAt(int pos) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_lista_item);
            JSONObject t = tareas.optJSONObject(pos);
            if (t == null) return v;
            boolean vencida = t.optBoolean("vencida");
            String fecha = t.optString("fecha", "");
            v.setTextViewText(R.id.item_titulo, t.optString("titulo"));
            v.setImageViewResource(R.id.item_icono, vencida ? R.drawable.w_ic_circulo_vencida : R.drawable.w_ic_circulo);
            // Dos textos de fecha (normal y vencida) para que el color siga el modo claro/oscuro
            v.setViewVisibility(R.id.item_fecha, !fecha.isEmpty() && !vencida ? View.VISIBLE : View.GONE);
            v.setViewVisibility(R.id.item_fecha_vencida, !fecha.isEmpty() && vencida ? View.VISIBLE : View.GONE);
            v.setTextViewText(R.id.item_fecha, fecha);
            v.setTextViewText(R.id.item_fecha_vencida, fecha);
            if (tema != null) {
                tema.tinte(v, R.id.item_fondo, "superficie2");
                tema.tinte(v, R.id.item_icono, vencida ? "vencida" : "casillaBorde");
                tema.texto(v, R.id.item_titulo, "texto");
                tema.texto(v, R.id.item_fecha, "tenue");
                tema.texto(v, R.id.item_fecha_vencida, "vencida");
            }
            v.setOnClickFillInIntent(R.id.item, WidgetsDatos.llenarTarea(t.optString("id")));
            return v;
        }

        @Override public RemoteViews getLoadingView() { return null; }

        @Override public int getViewTypeCount() { return 1; }

        @Override
        public long getItemId(int pos) {
            JSONObject t = tareas.optJSONObject(pos);
            return t == null ? pos : t.optString("id").hashCode();
        }

        @Override public boolean hasStableIds() { return true; }
    }
}
