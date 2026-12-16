package com.prodo.app.alarmas;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.app.NotificationManager;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * Puente con la web para los recordatorios del equipo:
 * ProdoAlarmas.programar({ alarmas }), estado(), pedirPermiso({ tipo }), probar({ pantallaCompleta }).
 */
@CapacitorPlugin(
    name = "ProdoAlarmas",
    permissions = { @Permission(alias = "notificaciones", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class AlarmasPlugin extends Plugin {

    @PluginMethod
    public void programar(PluginCall call) {
        String texto = call.getString("alarmas");
        if (texto == null) {
            call.reject("Faltan las alarmas");
            return;
        }
        List<Alarma> lista = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(texto);
            for (int i = 0; i < arr.length(); i++) {
                Alarma a = Alarma.desdeJson(arr.getJSONObject(i));
                if (!a.id.isEmpty()) lista.add(a);
            }
        } catch (JSONException e) {
            call.reject("Alarmas inválidas: " + e.getMessage());
            return;
        }
        AlarmaReceiver.crearCanales(getContext());
        AlarmasAlmacen.reemplazar(getContext(), lista);
        call.resolve();
    }

    @PluginMethod
    public void estado(PluginCall call) {
        call.resolve(leerEstado());
    }

    @PluginMethod
    public void pedirPermiso(PluginCall call) {
        String tipo = call.getString("tipo", "");
        String pkg = getContext().getPackageName();
        switch (tipo) {
            case "notificaciones":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    && getPermissionState("notificaciones") != PermissionState.GRANTED) {
                    requestPermissionForAlias("notificaciones", call, "despuesDeNotificaciones");
                    return;
                }
                if (!NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) abrirAjustesNotificaciones();
                break;
            case "alarmasExactas":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !AlarmasAlmacen.puedeExactas(getContext())) {
                    abrir(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + pkg)));
                }
                break;
            case "pantallaCompleta":
                if (Build.VERSION.SDK_INT >= 34 && !puedePantallaCompleta()) {
                    abrir(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + pkg)));
                }
                break;
            default:
                call.reject("Tipo de permiso desconocido: " + tipo);
                return;
        }
        call.resolve(leerEstado());
    }

    @PermissionCallback
    private void despuesDeNotificaciones(PluginCall call) {
        // Si lo negó para siempre, el diálogo ya no aparece: se abren los ajustes de la app
        if (!NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) abrirAjustesNotificaciones();
        call.resolve(leerEstado());
    }

    @PluginMethod
    public void probar(PluginCall call) {
        Alarma a = new Alarma();
        a.id = AlarmasAlmacen.PREFIJO_PRUEBA + "-" + System.currentTimeMillis();
        a.tareaId = "";
        a.titulo = "Recordatorio de prueba";
        a.cuerpo = "Así se verán tus recordatorios";
        a.cuando = System.currentTimeMillis() + 5_000;
        a.pantallaCompleta = Boolean.TRUE.equals(call.getBoolean("pantallaCompleta", true));
        a.posponerMin = 5;
        AlarmaReceiver.crearCanales(getContext());
        AlarmasAlmacen.agregar(getContext(), a);
        call.resolve();
    }

    private JSObject leerEstado() {
        JSObject r = new JSObject();
        r.put("notificaciones", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        r.put("alarmasExactas", AlarmasAlmacen.puedeExactas(getContext()));
        r.put("pantallaCompleta", puedePantallaCompleta());
        return r;
    }

    private boolean puedePantallaCompleta() {
        if (Build.VERSION.SDK_INT < 34) return true;
        NotificationManager nm = getContext().getSystemService(NotificationManager.class);
        return nm != null && nm.canUseFullScreenIntent();
    }

    private void abrirAjustesNotificaciones() {
        abrir(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
    }

    private void abrir(Intent i) {
        try {
            getActivity().startActivity(i);
        } catch (Exception e) {
            // Algunos fabricantes no tienen esa pantalla: se abren los detalles de la app
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getContext().getPackageName())));
        }
    }

    /** true si el APK se compiló con google-services.json (avisos del servidor por Firebase). */
    @PluginMethod
    public void firebase(PluginCall call) {
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject r = new JSObject();
        r.put("configurado", id != 0);
        call.resolve(r);
    }
}
