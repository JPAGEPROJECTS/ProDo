package com.prodo.app.widgets;

import android.content.Context;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Casillas marcadas desde el widget: { bloqueId: { tarea, marcado, ts, enviado } }.
 * Se muestran encima del snapshot hasta que la app las confirma. Si el token de la sesión sigue vigente
 * se envían al momento; si no, las envía la app la próxima vez que se abre. Nunca se usa el refresh token
 * (renovarlo aquí cerraría la sesión de la app).
 */
final class Marcas {
    private static final String CLAVE = "marcas";
    static final String SESION = "sesion";

    private Marcas() {}

    static synchronized JSONObject leer(Context c) {
        try {
            return new JSONObject(WidgetsDatos.prefs(c).getString(CLAVE, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static void escribir(Context c, JSONObject m) {
        WidgetsDatos.prefs(c).edit().putString(CLAVE, m.toString()).commit();
    }

    static synchronized void anotar(Context c, String tarea, String bloque, boolean marcado) {
        try {
            JSONObject m = leer(c);
            m.put(bloque, new JSONObject()
                .put("tarea", tarea)
                .put("marcado", marcado)
                .put("ts", System.currentTimeMillis())
                .put("enviado", false));
            escribir(c, m);
        } catch (JSONException ignorado) {
            // Valores simples: no ocurre
        }
    }

    /** Quita la marca si no cambió desde que se leyó (ts). */
    static synchronized void quitar(Context c, String bloque, long ts) {
        JSONObject m = leer(c);
        JSONObject x = m.optJSONObject(bloque);
        if (x == null || x.optLong("ts") != ts) return;
        m.remove(bloque);
        escribir(c, m);
    }

    private static synchronized void enviada(Context c, String bloque, long ts) {
        JSONObject m = leer(c);
        JSONObject x = m.optJSONObject(bloque);
        if (x == null || x.optLong("ts") != ts) return;
        try {
            x.put("enviado", true);
            escribir(c, m);
        } catch (JSONException ignorado) {
            // Valor simple: no ocurre
        }
    }

    /** Envía la marca a Supabase (con la sesión del usuario, así que aplican las políticas RLS). */
    static void enviar(Context c, String bloque) {
        JSONObject x = leer(c).optJSONObject(bloque);
        String guardada = WidgetsDatos.prefs(c).getString(SESION, null);
        if (x == null || guardada == null) return;
        HttpURLConnection h = null;
        try {
            JSONObject s = new JSONObject(guardada);
            if (s.optLong("expira") * 1000 < System.currentTimeMillis() + 30_000) return;
            long ts = x.optLong("ts");
            URL url = new URL(s.getString("url") + "/rest/v1/bloques?tipo=eq.checkbox&select=id&id=eq."
                + java.net.URLEncoder.encode(bloque, "UTF-8"));
            h = (HttpURLConnection) url.openConnection();
            h.setRequestMethod("PATCH");
            h.setConnectTimeout(4000);
            h.setReadTimeout(4000);
            h.setRequestProperty("apikey", s.getString("clave"));
            h.setRequestProperty("Authorization", "Bearer " + s.getString("token"));
            h.setRequestProperty("Content-Type", "application/json");
            h.setRequestProperty("Content-Profile", "prodo");
            h.setRequestProperty("Accept-Profile", "prodo");
            h.setRequestProperty("Prefer", "return=representation");
            h.setDoOutput(true);
            try (OutputStream o = h.getOutputStream()) {
                o.write(new JSONObject().put("marcado", x.optBoolean("marcado"))
                    .toString().getBytes(StandardCharsets.UTF_8));
            }
            if (h.getResponseCode() / 100 != 2) return;
            try (BufferedReader r = new BufferedReader(
                    new InputStreamReader(h.getInputStream(), StandardCharsets.UTF_8))) {
                String cuerpo = r.readLine();
                // [] = el servidor no dejó cambiarla (sin permiso o ya no existe)
                if (cuerpo == null || cuerpo.trim().equals("[]")) quitar(c, bloque, ts);
                else enviada(c, bloque, ts);
            }
        } catch (Exception sinRed) {
            // Queda pendiente: la app la envía al abrirse
        } finally {
            if (h != null) h.disconnect();
        }
    }
}
