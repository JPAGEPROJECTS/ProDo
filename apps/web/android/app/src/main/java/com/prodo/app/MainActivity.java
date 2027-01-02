package com.prodo.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.prodo.app.alarmas.AlarmasPlugin;
import com.prodo.app.sistema.SistemaPlugin;
import com.prodo.app.widgets.WidgetsPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugin local de los widgets (se registra antes de crear el puente)
        registerPlugin(WidgetsPlugin.class);
        // Plugin local de los recordatorios en pantalla completa
        registerPlugin(AlarmasPlugin.class);
        // Colores de las barras del sistema según el tema
        registerPlugin(SistemaPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // EdgeToEdge pone un velo sobre la barra de botones (en tablets se veía azul): se quita
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
        }
        int fondo = androidx.core.content.ContextCompat.getColor(this, R.color.prodo_fondo);
        // Oscuro de noche: sin destello claro mientras carga la web
        if (SistemaPlugin.deNoche(this)) fondo = android.graphics.Color.parseColor("#0B0B0D");
        getWindow().getDecorView().setBackgroundColor(fondo);
        getWindow().setNavigationBarColor(fondo);
        if (getBridge() != null) getBridge().getWebView().setBackgroundColor(fondo);
    }
}
