package com.prodo.reloj.datos

import org.json.JSONObject
import java.time.DayOfWeek
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZonedDateTime

/** Columnas de prodo.recordatorios (los personales) con el título de su tarea. */
const val CAMPOS_RECORDATORIO =
    "id,tarea_id,cuando,repetir,repetir_cada,repetir_veces,repetir_hasta,sonado,pantalla_completa,tareas!inner(titulo,completada)"

data class Recordatorio(
    val id: String,
    val tareaId: String,
    val titulo: String,
    val cuando: Instant,
    val repetir: String? = null,
    val cada: Int = 1,
    val veces: Int? = null,
    val hasta: Instant? = null,
    val sonado: Int = 0,
    val pantallaCompleta: Boolean = true,
) {
    /**
     * Cómo queda después de sonar, o null si no vuelve a sonar. Repite las reglas de
     * prodo.enviar_recordatorios, para que el reloj siga avisando aunque esté sin conexión.
     */
    fun despuesDeSonar(ahora: Instant, zona: ZoneId = ZoneId.systemDefault()): Recordatorio? {
        if (repetir == null || (veces != null && sonado + 1 >= veces)) return null
        val siguiente = siguienteRepeticion(cuando, repetir, cada, ahora, zona) ?: return null
        if (hasta != null && siguiente > hasta) return null
        return copy(cuando = siguiente, sonado = sonado + 1)
    }

    fun aJson() = JSONObject()
        .put("id", id).put("tarea_id", tareaId).put("cuando", cuando.toString())
        .put("repetir", repetir ?: JSONObject.NULL).put("repetir_cada", cada)
        .put("repetir_veces", veces ?: JSONObject.NULL).put("repetir_hasta", hasta?.toString() ?: JSONObject.NULL)
        .put("sonado", sonado).put("pantalla_completa", pantallaCompleta).put("tareas", JSONObject().put("titulo", titulo))

    companion object {
        fun de(o: JSONObject) = Recordatorio(
            id = o.getString("id"),
            tareaId = o.getString("tarea_id"),
            titulo = o.getJSONObject("tareas").getString("titulo"),
            cuando = instante(o.getString("cuando")),
            repetir = o.textoONulo("repetir"),
            cada = o.optInt("repetir_cada", 1),
            veces = if (o.isNull("repetir_veces")) null else o.getInt("repetir_veces"),
            hasta = o.textoONulo("repetir_hasta")?.let(::instante),
            sonado = o.optInt("sonado"),
            pantallaCompleta = o.optBoolean("pantalla_completa", true),
        )

        private fun instante(texto: String) = OffsetDateTime.parse(texto).toInstant()
    }
}

/** Igual que prodo.siguiente_repeticion: la primera vez futura. */
fun siguienteRepeticion(desde: Instant, repetir: String, cada: Int, ahora: Instant, zona: ZoneId): Instant? {
    val paso = when (repetir) {
        "minutos" -> Duration.ofMinutes(cada.toLong())
        "horas" -> Duration.ofHours(cada.toLong())
        else -> null
    }
    if (paso != null) {
        if (desde > ahora) return desde + paso
        val vueltas = Duration.between(desde, ahora).toMillis() / paso.toMillis() + 1
        return desde + paso.multipliedBy(vueltas)
    }
    var local: ZonedDateTime = desde.atZone(zona)
    repeat(1000) {
        local = when (repetir) {
            "diaria" -> local.plusDays(cada.toLong())
            "semanal" -> local.plusWeeks(cada.toLong())
            "mensual" -> local.plusMonths(cada.toLong())
            "anual" -> local.plusYears(cada.toLong())
            "laborables" -> {
                var dia = local.plusDays(1)
                while (dia.dayOfWeek == DayOfWeek.SATURDAY || dia.dayOfWeek == DayOfWeek.SUNDAY) dia = dia.plusDays(1)
                dia
            }
            else -> return null
        }
        if (local.toInstant() > ahora) return local.toInstant()
    }
    return null
}
