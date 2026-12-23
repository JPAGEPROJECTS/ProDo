package com.prodo.reloj.ui

import com.prodo.reloj.datos.Tarea
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val es = Locale.forLanguageTag("es")

/** "Hoy", "3:00 p. m.", "Ayer", "Mañana 9:00 a. m.", "mié 16 dic". Las 23:59 significan "sin hora". */
fun fechaCorta(cuando: Instant, zona: ZoneId = ZoneId.systemDefault(), hoy: LocalDate = LocalDate.now(zona)): String {
    val f = cuando.atZone(zona)
    val sinHora = f.hour == 23 && f.minute == 59
    val hora = "${if (f.hour % 12 == 0) 12 else f.hour % 12}:${"%02d".format(f.minute)} ${if (f.hour < 12) "a. m." else "p. m."}"
    return when (f.toLocalDate()) {
        hoy -> if (sinHora) "Hoy" else hora
        hoy.minusDays(1) -> "Ayer"
        hoy.plusDays(1) -> if (sinHora) "Mañana" else "Mañana $hora"
        else -> f.format(DateTimeFormatter.ofPattern("EEE d MMM", es)).replace(".", "")
    }
}

/** Encabezado de día en Próximas: "Mañana", "viernes 25". */
fun nombreDia(dia: LocalDate, hoy: LocalDate = LocalDate.now()): String =
    if (dia == hoy.plusDays(1)) "Mañana"
    else dia.format(DateTimeFormatter.ofPattern("EEEE d", es)).replaceFirstChar { it.uppercase(es) }

fun Tarea.vencida(ahora: Instant = Instant.now()) = !completada && fechaLimite?.isBefore(ahora) == true
