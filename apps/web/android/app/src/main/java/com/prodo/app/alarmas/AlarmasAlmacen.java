package com.prodo.app.alarmas;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * Guarda las alarmas en SharedPreferences y las programa en AlarmManager.
 * La lista guardada permite reprogramarlas al reiniciar el teléfono o actualizar la app.
 */
public final class AlarmasAlmacen {
    private static final String PREFS = "prodo_alarmas";
    private static final String CLAVE = "lista";
    /** Las alarmas que ya sonaron se guardan un día más (por si se pospone desde la notificación). */
    private static final long CONSERVAR_MS = 24L * 60 * 60 * 1000;
    /** Las de prueba no las borra programar(): la web puede reprogramar justo después de probar. */
    public static final String PREFIJO_PRUEBA = "prueba";
    /** Las pospuestas desde el teléfono tampoco: la web no las conoce. */
    public static final String PREFIJO_POSPUESTA = "pospuesta:";

    private AlarmasAlmacen() {}

    public static synchronized List<Alarma> leer(Context ctx) {
        List<Alarma> lista = new ArrayList<>();
        String texto = prefs(ctx).getString(CLAVE, "[]");
        try {
            JSONArray arr = new JSONArray(texto);
            for (int i = 0; i < arr.length(); i++) {
                Alarma a = Alarma.desdeJson(arr.getJSONObject(i));
                if (!a.id.isEmpty()) lista.add(a);
            }
        } catch (JSONException ignorado) {
            // Lista dañada: se empieza de cero
        }
        return lista;
    }

    private static synchronized void guardar(Context ctx, List<Alarma> lista) {
        long limite = System.currentTimeMillis() - CONSERVAR_MS;
        JSONArray arr = new JSONArray();
        for (Alarma a : lista) if (a.cuando >= limite) arr.put(a.aJson());
        prefs(ctx).edit().putString(CLAVE, arr.toString()).apply();
    }

    public static Alarma buscar(Context ctx, String id) {
        if (id == null) return null;
        for (Alarma a : leer(ctx)) if (a.id.equals(id)) return a;
        return null;
    }

    /** Reemplaza todo el conjunto: cancela las que ya no vienen y programa las nuevas. */
    public static synchronized void reemplazar(Context ctx, List<Alarma> nuevas) {
        Set<String> ids = new HashSet<>();
        for (Alarma a : nuevas) ids.add(a.id);
        List<Alarma> final_ = new ArrayList<>(nuevas);
        for (Alarma vieja : leer(ctx)) {
            if (ids.contains(vieja.id)) continue;
            boolean propia = vieja.id.startsWith(PREFIJO_PRUEBA) || vieja.id.startsWith(PREFIJO_POSPUESTA);
            boolean yaSono = vieja.cuando <= System.currentTimeMillis();
            // La que ya sonó se conserva: la pantalla completa y "Posponer" la buscan por id
            if (yaSono || (propia && vieja.cuando > System.currentTimeMillis())) {
                final_.add(vieja);
            } else {
                cancelar(ctx, vieja);
            }
        }
        guardar(ctx, final_);
        for (Alarma a : final_) programar(ctx, a);
    }

    /** Agrega o actualiza una sola alarma (prueba o pospuesta) y la programa. */
    public static synchronized void agregar(Context ctx, Alarma nueva) {
        List<Alarma> lista = leer(ctx);
        List<Alarma> final_ = new ArrayList<>();
        for (Alarma a : lista) if (!a.id.equals(nueva.id)) final_.add(a);
        final_.add(nueva);
        guardar(ctx, final_);
        programar(ctx, nueva);
    }

    /** Vuelve a sonar dentro de posponerMin minutos. */
    public static void posponer(Context ctx, String id) {
        Alarma a = buscar(ctx, id);
        if (a == null) return;
        // Se guarda con otro id para que la próxima sincronización de la web no la borre
        synchronized (AlarmasAlmacen.class) {
            List<Alarma> resto = new ArrayList<>();
            for (Alarma x : leer(ctx)) if (!x.id.equals(id)) resto.add(x);
            guardar(ctx, resto);
        }
        if (!a.id.startsWith(PREFIJO_POSPUESTA) && !a.id.startsWith(PREFIJO_PRUEBA)) a.id = PREFIJO_POSPUESTA + a.id;
        a.cuando = System.currentTimeMillis() + a.posponerMin * 60_000L;
        agregar(ctx, a);
    }

    /** Tras reiniciar o actualizar: AlarmManager las olvida, se programan de nuevo. */
    public static void reprogramarTodas(Context ctx) {
        for (Alarma a : leer(ctx)) programar(ctx, a);
    }

    public static boolean puedeExactas(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        return am != null && am.canScheduleExactAlarms();
    }

    private static void programar(Context ctx, Alarma a) {
        if (a.cuando <= System.currentTimeMillis()) return;
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent disparo = intentDisparo(ctx, a, PendingIntent.FLAG_UPDATE_CURRENT);
        try {
            if (puedeExactas(ctx)) {
                PendingIntent mostrar = PendingIntent.getActivity(
                    ctx,
                    a.codigo(),
                    Enlaces.abrir(ctx, a.tareaId, null),
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(a.cuando, mostrar), disparo);
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, a.cuando, disparo);
            }
        } catch (SecurityException e) {
            // Sin permiso de alarmas exactas: se programa inexacta (puede llegar unos minutos tarde)
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, a.cuando, disparo);
        }
    }

    private static void cancelar(Context ctx, Alarma a) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        PendingIntent pi = intentDisparo(ctx, a, PendingIntent.FLAG_NO_CREATE);
        if (am != null && pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    private static PendingIntent intentDisparo(Context ctx, Alarma a, int bandera) {
        Intent i = new Intent(ctx, AlarmaReceiver.class)
            .setAction(AlarmaReceiver.ACCION_DISPARAR)
            // El Uri hace único el intent por alarma (además del requestCode)
            .setData(Uri.parse("prodo-alarma://" + Uri.encode(a.id)))
            .putExtra(AlarmaReceiver.EXTRA_ID, a.id);
        return PendingIntent.getBroadcast(ctx, a.codigo(), i, bandera | PendingIntent.FLAG_IMMUTABLE);
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
