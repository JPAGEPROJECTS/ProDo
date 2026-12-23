package com.prodo.reloj.ui

import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.wear.compose.material3.DatePicker
import androidx.wear.compose.material3.TimePicker
import com.prodo.reloj.R
import com.prodo.reloj.datos.Repositorio
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

private enum class Paso { OPCIONES, DIA, HORA }

/** Elegir cuándo avisar: atajos o día y hora a mano. */
@Composable
fun Recordar(repo: Repositorio, tareaId: String, cerrar: () -> Unit) {
    var paso by rememberSaveable { mutableStateOf(Paso.OPCIONES) }
    var dia by rememberSaveable { mutableStateOf(LocalDate.now()) }
    val tarea = repo.tarea(tareaId)
    val contexto = LocalContext.current

    fun guardar(cuando: Instant) {
        if (tarea != null) {
            repo.recordar(tarea, cuando)
            Toast.makeText(contexto, cuantoFalta(cuando), Toast.LENGTH_LONG).show()
        }
        cerrar()
    }
    fun aLas(d: LocalDate, hora: LocalTime) = d.atTime(hora).atZone(ZoneId.systemDefault()).toInstant()

    when (paso) {
        Paso.DIA -> DatePicker(initialDate = dia, onDatePicked = { dia = it; paso = Paso.HORA }, minValidDate = LocalDate.now())
        Paso.HORA -> TimePicker(
            initialTime = LocalTime.now().plusHours(1).withMinute(0),
            onTimePicked = { hora ->
                // Una hora que ya pasó hoy se entiende como mañana
                val elegida = aLas(dia, hora)
                guardar(if (elegida > Instant.now()) elegida else aLas(dia.plusDays(1), hora))
            },
        )
        Paso.OPCIONES -> Pantalla("Recordarme", repo) { spec ->
            val ahora = LocalDateTime.now()
            val atajos = buildList {
                add("En 10 min" to Instant.now().plusSeconds(600))
                add("En 1 hora" to Instant.now().plusSeconds(3600))
                if (ahora.hour < 20) add("Esta noche a las 8" to aLas(ahora.toLocalDate(), LocalTime.of(20, 0)))
                add("Mañana a las 9" to aLas(ahora.toLocalDate().plusDays(1), LocalTime.of(9, 0)))
            }
            items(atajos.size, key = { atajos[it].first }) { i ->
                FilaBoton(atajos[i].first, spec, R.drawable.ic_campana) { guardar(atajos[i].second) }
            }
            item(key = "hoy-hora") { FilaBoton("Hoy a otra hora", spec, R.drawable.ic_campana) { dia = LocalDate.now(); paso = Paso.HORA } }
            item(key = "otro-dia") { FilaBoton("Otro día", spec, R.drawable.ic_calendario) { paso = Paso.DIA } }
        }
    }
}
