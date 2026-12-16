package com.prodo.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.prodo.app.alarmas.AlarmasPlugin;
import com.prodo.app.widgets.WidgetsPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugin local de los widgets (se registra antes de crear el puente)
        registerPlugin(WidgetsPlugin.class);
        // Plugin local de los recordatorios en pantalla completa
        registerPlugin(AlarmasPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
