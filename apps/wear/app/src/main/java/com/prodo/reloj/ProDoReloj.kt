package com.prodo.reloj

import android.app.Application
import android.content.ComponentName
import android.content.Context
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.prodo.reloj.datos.Actualizador
import com.prodo.reloj.datos.Api
import com.prodo.reloj.datos.Repositorio
import com.prodo.reloj.superficies.HoyTile
import com.prodo.reloj.superficies.PendientesComplicacion
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

private const val WEB = "https://prodo-one.vercel.app"

class ProDoReloj : Application() {
    val repo: Repositorio by lazy {
        Repositorio(
            api = Api(
                BuildConfig.SUPABASE_URL.trimEnd('/'),
                BuildConfig.SUPABASE_CLAVE,
                getSharedPreferences("sesion", MODE_PRIVATE),
            ),
            prefs = getSharedPreferences("datos", MODE_PRIVATE),
            alcance = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate),
            alCambiarHoy = ::refrescarSuperficies,
            alCambiarRecordatorios = { Alarmas.programar(this, it) },
        )
    }

    val actualizador: Actualizador by lazy {
        Actualizador(WEB, BuildConfig.VERSION_CODE.toLong()) { apk, largo -> instalarApk(this, apk, largo) }
    }

    /** Redibuja el tile y la complicación con lo que hay guardado. */
    private fun refrescarSuperficies() {
        TileService.getUpdater(this).requestUpdate(HoyTile::class.java)
        ComplicationDataSourceUpdateRequester
            .create(this, ComponentName(this, PendientesComplicacion::class.java)).requestUpdateAll()
    }
}

val Context.repo get() = (applicationContext as ProDoReloj).repo

/** Envía la cola y trae Hoy en segundo plano, para que el tile y la complicación estén al día. */
class SincronizarWorker(ctx: Context, p: WorkerParameters) : CoroutineWorker(ctx, p) {
    override suspend fun doWork(): Result = withContext(Dispatchers.Main) {
        val repo = applicationContext.repo
        if (repo.usuario.value == null || repo.cargarHoy()) Result.success() else Result.retry()
    }

    companion object {
        private val conRed = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun programar(ctx: Context) = WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(
            "hoy", ExistingPeriodicWorkPolicy.UPDATE,
            // Cada 30 min para que los recordatorios puestos en el teléfono lleguen pronto
            PeriodicWorkRequestBuilder<SincronizarWorker>(30, TimeUnit.MINUTES).setConstraints(conRed).build(),
        )

        /** Para lo que quedó sin enviar al cerrar la app: sale en cuanto haya red. */
        fun enviarPendientes(ctx: Context) = WorkManager.getInstance(ctx).enqueueUniqueWork(
            "pendientes", ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<SincronizarWorker>().setConstraints(conRed).build(),
        )
    }
}
