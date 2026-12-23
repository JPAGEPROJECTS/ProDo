package com.prodo.reloj

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import java.io.InputStream

/**
 * Instala el APK descargado sobre esta misma app. Android exige que venga firmado con la misma clave
 * y que la app tenga permiso de instalar (se da una sola vez desde la PC, ver CLAUDE.md).
 */
fun instalarApk(ctx: Context, apk: InputStream, largo: Long) {
    if (!ctx.packageManager.canRequestPackageInstalls()) throw SecurityException("Sin permiso de instalar")
    val instalador = ctx.packageManager.packageInstaller
    val opciones = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
        setAppPackageName(ctx.packageName)
        // Desde Android 12, actualizarse a sí misma puede no pedir confirmación
        if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    }
    val id = instalador.createSession(opciones)
    try {
        instalador.openSession(id).use { sesion ->
            sesion.openWrite("ProDo-reloj.apk", 0, largo).use { salida ->
                apk.copyTo(salida)
                sesion.fsync(salida)
            }
            val aviso = PendingIntent.getBroadcast(
                ctx, id, Intent(ctx, ResultadoInstalacion::class.java),
                // Mutable: el sistema le agrega el resultado
                PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0,
            )
            sesion.commit(aviso.intentSender)
        }
    } catch (e: Exception) {
        runCatching { instalador.abandonSession(id) }
        throw e
    }
}

class ResultadoInstalacion : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val actualizador = (ctx.applicationContext as ProDoReloj).actualizador
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                actualizador.entregado()
                @Suppress("DEPRECATION")
                val confirmar = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                try {
                    ctx.startActivity(confirmar!!.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (_: Exception) {
                    actualizador.fallo("El reloj no pudo pedir la confirmación.")
                }
            }
            PackageInstaller.STATUS_SUCCESS -> actualizador.entregado()
            PackageInstaller.STATUS_FAILURE_ABORTED -> actualizador.entregado()
            else -> actualizador.fallo("No se pudo instalar la actualización.")
        }
    }
}
