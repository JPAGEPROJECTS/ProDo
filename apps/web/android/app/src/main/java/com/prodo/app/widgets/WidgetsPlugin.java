package com.prodo.app.widgets;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Puente con la web: ProdoWidgets.guardar({ datos }) guarda el snapshot y redibuja los widgets. */
@CapacitorPlugin(name = "ProdoWidgets")
public class WidgetsPlugin extends Plugin {
    @PluginMethod
    public void guardar(PluginCall call) {
        String datos = call.getString("datos");
        if (datos == null) {
            call.reject("Faltan los datos");
            return;
        }
        WidgetsDatos.guardar(getContext(), datos);
        call.resolve();
    }

    /** Token de acceso vigente, para enviar las casillas marcadas desde el widget. */
    @PluginMethod
    public void sesion(PluginCall call) {
        WidgetsDatos.prefs(getContext()).edit().putString(Marcas.SESION, call.getString("datos")).apply();
        call.resolve();
    }

    @PluginMethod
    public void pendientes(PluginCall call) {
        call.resolve(new JSObject().put("marcas", Marcas.leer(getContext()).toString()));
    }

    @PluginMethod
    public void confirmar(PluginCall call) {
        String bloque = call.getString("bloque");
        Long ts = call.getData().optLong("ts");
        if (bloque != null) Marcas.quitar(getContext(), bloque, ts);
        call.resolve();
    }

    @PluginMethod
    public void limpiar(PluginCall call) {
        WidgetsDatos.limpiar(getContext());
        call.resolve();
    }
}
