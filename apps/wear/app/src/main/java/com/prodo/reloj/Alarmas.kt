package com.prodo.reloj

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.provider.Settings
import com.prodo.reloj.datos.Recordatorio
import java.time.Instant

private const val CANAL = "recordatorios"
private const val SONAR = "com.prodo.reloj.SONAR"
internal const val HECHO = "com.prodo.reloj.HECHO"
internal const val POSPONER = "com.prodo.reloj.POSPONER"
private const val CANAL_ALARMA = "alarmas"
private const val MINUTOS_POSPUESTO = 10L
/** Si el reloj estaba apagado a la hora, el aviso sale al encender; más viejo que esto, ya no. */
private const val HORAS_ATRASADO = 24L

/** Programa en el reloj los recordatorios guardados, para que suenen sin el teléfono ni conexión. */
object Alarmas {
    fun programar(ctx: Context, recordatorios: List<Recordatorio>) {
        val prefs = ctx.getSharedPreferences("alarmas", Context.MODE_PRIVATE)
        val gestor = ctx.getSystemService(AlarmManager::class.java)
        prefs.getStringSet("ids", emptySet()).orEmpty().forEach { gestor.cancel(aviso(ctx, SONAR, it)) }
        // Los que ya sonaron no vienen en la lista, así que uno atrasado es que se perdió
        val ahora = Instant.now()
        val futuros = recordatorios.filter { it.cuando > ahora.minusSeconds(HORAS_ATRASADO * 3600) }
        futuros.forEach { poner(ctx, maxOf(it.cuando, ahora), aviso(ctx, SONAR, it.id)) }
        prefs.edit().putStringSet("ids", futuros.map { it.id }.toSet()).apply()
    }

    private fun poner(ctx: Context, cuando: Instant, que: PendingIntent) {
        val gestor = ctx.getSystemService(AlarmManager::class.java)
        try {
            gestor.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cuando.toEpochMilli(), que)
        } catch (_: SecurityException) {
            // Sin permiso de alarma exacta suena con algo de retraso, pero suena
            gestor.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cuando.toEpochMilli(), que)
        }
    }

    private const val BANDERAS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

    private fun aviso(ctx: Context, accion: String, id: String) = PendingIntent.getBroadcast(
        ctx, id.hashCode(), Intent(ctx, AvisoRecordatorio::class.java).setAction(accion).putExtra("id", id), BANDERAS,
    )

    internal fun mostrar(ctx: Context, id: String, tareaId: String, titulo: String, pantallaCompleta: Boolean) {
        val avisos = ctx.getSystemService(NotificationManager::class.java)
        avisos.createNotificationChannel(
            NotificationChannel(CANAL, ctx.getString(R.string.canal_recordatorios), NotificationManager.IMPORTANCE_HIGH)
                .apply { enableVibration(true); vibrationPattern = longArrayOf(0, 400, 200, 400) },
        )
        avisos.createNotificationChannel(
            NotificationChannel(CANAL_ALARMA, ctx.getString(R.string.canal_alarmas), NotificationManager.IMPORTANCE_HIGH)
                .apply { enableVibration(true); vibrationPattern = longArrayOf(0, 700, 300, 700, 300, 700) },
        )
        fun accion(accion: String, icono: Int, texto: String): Notification.Action {
            val intent = Intent(ctx, AvisoRecordatorio::class.java).setAction(accion)
                .putExtra("id", id).putExtra("tarea", tareaId).putExtra("titulo", titulo)
            val que = PendingIntent.getBroadcast(ctx, "$accion:$id".hashCode(), intent, BANDERAS)
            return Notification.Action.Builder(Icon.createWithResource(ctx, icono), texto, que).build()
        }
        val abrir = PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java), BANDERAS)
        val aviso = Notification.Builder(ctx, if (pantallaCompleta) CANAL_ALARMA else CANAL)
                .setSmallIcon(R.drawable.ic_check)
                .setContentTitle(titulo)
                .setContentText("Recordatorio")
                .setCategory(if (pantallaCompleta) Notification.CATEGORY_ALARM else Notification.CATEGORY_REMINDER)
                .setContentIntent(abrir)
                .setAutoCancel(true)
                .addAction(accion(HECHO, R.drawable.ic_check, "Hecho"))
                .addAction(accion(POSPONER, R.drawable.ic_actualizar, "Posponer $MINUTOS_POSPUESTO min"))
        val pantalla = Intent(ctx, AlarmaActivity::class.java)
            .putExtra("id", id).putExtra("tarea", tareaId).putExtra("titulo", titulo)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (pantallaCompleta) {
            aviso.setFullScreenIntent(PendingIntent.getActivity(ctx, id.hashCode(), pantalla, BANDERAS), true)
        }
        avisos.notify(id.hashCode(), aviso.build())
        // Wear OS no admite pantalla completa desde la notificación (que queda para vibrar y como respaldo)
        if (pantallaCompleta && Settings.canDrawOverlays(ctx)) ctx.startActivity(pantalla)
    }
}

class AvisoRecordatorio : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val repo = ctx.repo
        val id = intent.getStringExtra("id") ?: return
        val avisos = ctx.getSystemService(NotificationManager::class.java)
        when (intent.action) {
            SONAR -> {
                val r = repo.sono(id) ?: return
                if (!repo.completadaSinEnviar(r.tareaId)) Alarmas.mostrar(ctx, id, r.tareaId, r.titulo, r.pantallaCompleta)
            }
            HECHO -> {
                avisos.cancel(id.hashCode())
                repo.completarPorId(intent.getStringExtra("tarea") ?: return)
                // El proceso puede cerrarse enseguida: WorkManager asegura el envío
                SincronizarWorker.enviarPendientes(ctx)
            }
            POSPONER -> {
                avisos.cancel(id.hashCode())
                repo.posponer(
                    id, intent.getStringExtra("tarea") ?: return, intent.getStringExtra("titulo").orEmpty(),
                    MINUTOS_POSPUESTO,
                )
            }
        }
    }
}

/** Android borra las alarmas al reiniciar o actualizar la app: se vuelven a poner. */
class Reprogramar : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        Alarmas.programar(ctx, ctx.repo.alarmas())
        SincronizarWorker.programar(ctx)
    }
}
