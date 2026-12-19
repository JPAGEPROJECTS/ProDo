package com.prodo.app.sistema;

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

/**
 * Pinta las barras del sistema (estado y navegación) con el fondo de la app, según el tema
 * elegido en Ajustes. En tablets con botones de navegación evita la barra azul de Capacitor.
 */
@CapacitorPlugin(name = "ProdoSistema")
public class SistemaPlugin extends Plugin {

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
