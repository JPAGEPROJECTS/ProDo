package com.prodo.app.widgets;

import android.content.Context;
import android.content.Intent;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StrikethroughSpan;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import com.prodo.app.R;
import org.json.JSONArray;
import org.json.JSONObject;

/** Da las filas del widget "Tarea": un bloque por fila (texto, casilla, título o separador). */
public class TareaServicio extends RemoteViewsService {
    static final String EXTRA_TAREA = "tarea";

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Fabrica(getApplicationContext(), intent.getStringExtra(EXTRA_TAREA));
    }

    private static class Fabrica implements RemoteViewsFactory {
        private final Context c;
        private final String tareaId;
        private JSONArray bloques = new JSONArray();

        Fabrica(Context c, String tareaId) {
            this.c = c;
            this.tareaId = tareaId;
        }

        @Override public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            JSONObject t = WidgetsDatos.tarea(WidgetsDatos.leer(c), tareaId);
            JSONArray l = t == null ? null : t.optJSONArray("bloques");
            bloques = l == null ? new JSONArray() : l;
        }

        @Override public void onDestroy() {}

        @Override
        public int getCount() {
            return bloques.length();
        }

        @Override
        public RemoteViews getViewAt(int pos) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_bloque);
            JSONObject b = bloques.optJSONObject(pos);
            if (b == null) return v;
            String tipo = b.optString("tipo");
            String texto = b.optString("contenido");
            boolean casilla = "checkbox".equals(tipo);
            boolean marcado = casilla && b.optBoolean("marcado");
            boolean separador = "separador".equals(tipo);

            int campo = R.id.bloque_texto;
            if ("titulo".equals(tipo)) campo = R.id.bloque_titulo;
            else if (marcado) campo = R.id.bloque_hecho;
            CharSequence mostrado = texto;
            if (marcado) {
                SpannableString s = new SpannableString(texto);
                s.setSpan(new StrikethroughSpan(), 0, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                mostrado = s;
            }
            for (int id : new int[] {R.id.bloque_texto, R.id.bloque_titulo, R.id.bloque_hecho}) {
                v.setViewVisibility(id, !separador && id == campo ? View.VISIBLE : View.GONE);
            }
            v.setTextViewText(campo, mostrado);
            v.setViewVisibility(R.id.bloque_linea, separador ? View.VISIBLE : View.GONE);
            v.setViewVisibility(R.id.bloque_casilla, casilla ? View.VISIBLE : View.GONE);
            v.setImageViewResource(R.id.bloque_casilla, marcado ? R.drawable.w_ic_marcado : R.drawable.w_ic_circulo);
            v.setContentDescription(R.id.bloque_casilla,
                c.getString(marcado ? R.string.w_marcado : R.string.w_sin_marcar));
            float densidad = c.getResources().getDisplayMetrics().density;
            v.setViewPadding(R.id.bloque, Math.round(b.optInt("nivel") * 16 * densidad), 0, 0, 0);
            v.setOnClickFillInIntent(R.id.bloque, WidgetsDatos.llenarTarea(tareaId));
            return v;
        }

        @Override public RemoteViews getLoadingView() { return null; }

        @Override public int getViewTypeCount() { return 1; }

        @Override public long getItemId(int pos) { return pos; }

        @Override public boolean hasStableIds() { return false; }
    }
}
