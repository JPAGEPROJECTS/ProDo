package com.prodo.app.sistema;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.prodo.app.widgets.HorarioNocturno;

/**
 * Pinta las barras del sistema (estado y navegación) con el fondo de la app, según el tema
 * elegido en Ajustes. En tablets con botones de navegación evita la barra azul de Capacitor.
 */
@CapacitorPlugin(name = "ProdoSistema")
public class SistemaPlugin extends Plugin {

    private static final String PREFS = "prodo_noche";

    /** Horario nocturno (vacío = apagado) para abrir ya oscuro, antes de cargar la web. */
    @PluginMethod
    public void horarioNoche(PluginCall call) {
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("desde", call.getString("desde", ""))
            .putString("hasta", call.getString("hasta", ""))
            .apply();
        call.resolve();
    }

    /** true si al abrir toca verse oscuro por el horario. */
    public static boolean deNoche(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return HorarioNocturno.activoAhora(p.getString("desde", ""), p.getString("hasta", ""));
    }

    @PluginMethod
    public void colores(PluginCall call) {
        final String fondo = call.getString("fondo", "#0B0B0D");
        final boolean claro = Boolean.TRUE.equals(call.getBoolean("claro", false));
        getActivity().runOnUiThread(() -> {
            try {
                int color = Color.parseColor(fondo);
                Window w = getActivity().getWindow();
                w.getDecorView().setBackgroundColor(color);
                w.setNavigationBarColor(color);
                w.setStatusBarColor(Color.TRANSPARENT);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    // Sin el velo gris/azulado que Android pone sobre la barra de botones
                    w.setNavigationBarContrastEnforced(false);
                    w.setStatusBarContrastEnforced(false);
                }
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().setBackgroundColor(color);
                }
                WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
                c.setAppearanceLightStatusBars(claro);
                c.setAppearanceLightNavigationBars(claro);
                call.resolve(new JSObject());
            } catch (IllegalArgumentException e) {
                call.reject("Color inválido: " + fondo);
            }
        });
    }
}
