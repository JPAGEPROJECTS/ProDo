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
        private JSONObject marcas = new JSONObject();
        private Tema tema;
        private boolean editable;

        Fabrica(Context c, String tareaId) {
            this.c = c;
            this.tareaId = tareaId;
        }

        @Override public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            JSONObject d = WidgetsDatos.leer(c);
            JSONObject t = WidgetsDatos.tarea(d, tareaId);
            marcas = Marcas.leer(c);
            tema = Tema.de(d);
            editable = t != null && t.optBoolean("editable");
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
            String bloqueId = b.optString("id");
            JSONObject marca = marcas.optJSONObject(bloqueId);
            boolean marcado = casilla
                && (marca != null ? marca.optBoolean("marcado") : b.optBoolean("marcado"));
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
            v.setViewVisibility(R.id.casilla_borde, marcado ? View.GONE : View.VISIBLE);
            v.setViewVisibility(R.id.casilla_check, marcado ? View.VISIBLE : View.GONE);
            v.setContentDescription(R.id.bloque_casilla,
                c.getString(marcado ? R.string.w_marcado : R.string.w_sin_marcar));
            if (tema != null) {
                v.setTextColor(R.id.bloque_texto, tema.texto);
                v.setTextColor(R.id.bloque_titulo, tema.texto);
                v.setTextColor(R.id.bloque_hecho, tema.tenue);
                Tema.tenir(v, R.id.bloque_linea, tema.linea);
                Tema.tenir(v, R.id.casilla_fondo, marcado ? tema.acento : tema.casillaFondo);
                Tema.tenir(v, R.id.casilla_borde, tema.casillaBorde);
                Tema.tenir(v, R.id.casilla_check, tema.acentoTinta);
            } else {
                Tema.tenir(v, R.id.casilla_fondo, c.getColor(marcado ? R.color.w_acento : R.color.w_fondo));
                Tema.tenir(v, R.id.casilla_borde, c.getColor(R.color.w_tenue));
                Tema.tenir(v, R.id.casilla_check, c.getColor(R.color.w_acento_tinta));
                Tema.tenir(v, R.id.bloque_linea, c.getColor(R.color.w_linea));
            }

            float densidad = c.getResources().getDisplayMetrics().density;
            // Las casillas son más altas para que se puedan tocar bien
            int vertical = Math.round((casilla ? 11 : 4) * densidad);
            v.setViewPadding(R.id.bloque, Math.round(b.optInt("nivel") * 16 * densidad), vertical, 0, vertical);
            // Siempre se asigna (las filas se reutilizan); sin datos, el toque no hace nada
            Intent toque = new Intent();
            if (casilla && editable && !bloqueId.isEmpty()) {
                toque.putExtra("tarea", tareaId);
                toque.putExtra("bloque", bloqueId);
                toque.putExtra("marcado", !marcado);
            }
            v.setOnClickFillInIntent(R.id.bloque, toque);
            return v;
        }

        @Override public RemoteViews getLoadingView() { return null; }

        @Override public int getViewTypeCount() { return 1; }

        @Override public long getItemId(int pos) { return pos; }

        @Override public boolean hasStableIds() { return false; }
    }
}
