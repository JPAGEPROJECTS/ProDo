package com.prodo.app.widgets;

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
}
