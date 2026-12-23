package com.prodo.reloj.datos

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.IOException
import java.io.InputStream
import java.util.concurrent.TimeUnit

/** Estado del botón "Actualizar". [aviso] explica qué falta o qué salió mal. */
data class Actualizacion(val hayNueva: Boolean = false, val ocupado: Boolean = false, val aviso: String? = null)

/**
 * Actualizaciones del reloj sin PC: compara el versionCode instalado con /descargas/version-reloj.json
 * (lo escribe scripts/apk-reloj.mjs) y entrega el APK nuevo a [instalar].
 */
class Actualizador(
    private val web: String,
    private val instalada: Long,
    private val instalar: (apk: InputStream, largo: Long) -> Unit,
) {
    // Sin callTimeout: el APK puede tardar por Bluetooth; readTimeout corta si se queda parado
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build()

    private val _estado = MutableStateFlow(Actualizacion())
    val estado: StateFlow<Actualizacion> = _estado

    /** Sin red o sin archivo publicado no se muestra nada: no es un error para la persona. */
    suspend fun buscar() = withContext(Dispatchers.IO) {
        val publicada = try {
            pedir("version-reloj.json") { cuerpo, _ -> JSONObject(cuerpo.reader().readText()).getLong("version") }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            return@withContext
        }
        _estado.update { it.copy(hayNueva = publicada > instalada) }
    }

    /** Descarga el APK y abre la instalación. La app se cierra sola al terminar. */
    suspend fun actualizar() {
        if (_estado.value.ocupado) return
        _estado.update { it.copy(ocupado = true, aviso = null) }
        try {
            withContext(Dispatchers.IO) { pedir("ProDo-reloj.apk", instalar) }
        } catch (e: CancellationException) {
            _estado.update { it.copy(ocupado = false) }
            throw e
        } catch (_: SecurityException) {
            fallo("Falta el permiso de instalar. Se da una vez desde la PC.")
        } catch (_: IOException) {
            fallo("No se pudo descargar. Revisa la conexión.")
        } catch (_: Exception) {
            fallo("No se pudo instalar.")
        }
    }

    fun fallo(aviso: String) = _estado.update { it.copy(ocupado = false, aviso = aviso) }

    /** El sistema ya tiene el APK: falta que la persona confirme o que termine solo. */
    fun entregado() = _estado.update { it.copy(ocupado = false) }

    private fun <T> pedir(archivo: String, usar: (InputStream, Long) -> T): T {
        val peticion = Request.Builder().url("$web/descargas/$archivo").header("Cache-Control", "no-cache").build()
        return http.newCall(peticion).execute().use { r ->
            val cuerpo = r.body
            if (!r.isSuccessful || cuerpo == null) throw IOException("HTTP ${r.code}")
            usar(cuerpo.byteStream(), cuerpo.contentLength())
        }
    }
}
