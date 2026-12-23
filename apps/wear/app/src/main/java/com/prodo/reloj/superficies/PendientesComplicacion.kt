package com.prodo.reloj.superficies

import android.app.PendingIntent
import android.content.Intent
import android.graphics.drawable.Icon
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService
import com.prodo.reloj.MainActivity
import com.prodo.reloj.R
import com.prodo.reloj.repo

/** Cuántas tareas quedan hoy, en la carátula. En formato largo muestra la próxima. */
class PendientesComplicacion : SuspendingComplicationDataSourceService() {
    override fun getPreviewData(type: ComplicationType) = armar(type, 3, "Comprar café")

    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData? {
        val pendientes = repo.hoy.value.orEmpty().filter { !it.completada }
        return armar(request.complicationType, pendientes.size, pendientes.firstOrNull()?.titulo)
    }

    private fun armar(tipo: ComplicationType, cuantas: Int, proxima: String?): ComplicationData? {
        val descripcion = texto(if (cuantas == 1) "1 tarea para hoy" else "$cuantas tareas para hoy")
        val icono = MonochromaticImage.Builder(Icon.createWithResource(this, R.drawable.ic_check)).build()
        val abrir = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return when (tipo) {
            ComplicationType.SHORT_TEXT -> ShortTextComplicationData.Builder(texto("$cuantas"), descripcion)
                .setMonochromaticImage(icono).setTapAction(abrir).build()
            ComplicationType.LONG_TEXT -> LongTextComplicationData.Builder(texto(proxima ?: "Todo listo por hoy"), descripcion)
                .setMonochromaticImage(icono).setTapAction(abrir).build()
            else -> null
        }
    }

    private fun texto(t: String) = PlainComplicationText.Builder(t).build()
}
