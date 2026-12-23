package com.prodo.reloj.ui

import android.app.Activity
import android.app.RemoteInput
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnItemScope
import androidx.wear.compose.material3.Card
import androidx.wear.compose.material3.CardDefaults
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.TransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import androidx.wear.input.RemoteInputIntentHelper
import androidx.wear.input.wearableExtender
import com.prodo.reloj.R
import com.prodo.reloj.datos.Tarea

/** Casilla de ProDo: redonda para tareas, cuadrada para los puntos de una tarea. */
@Composable
fun Casilla(marcada: Boolean, cambiar: (Boolean) -> Unit, descripcion: String, color: Color?, forma: Shape = CircleShape) {
    val vibrar = LocalHapticFeedback.current
    Box(
        Modifier
            .size(48.dp)
            .toggleable(marcada, role = Role.Checkbox) {
                vibrar.performHapticFeedback(if (it) HapticFeedbackType.Confirm else HapticFeedbackType.ToggleOff)
                cambiar(it)
            }
            .semantics { contentDescription = descripcion },
        contentAlignment = Alignment.Center,
    ) {
        val tono = color ?: if (marcada) Tinta.lima else Tinta.casilla
        Box(
            Modifier.size(22.dp).then(if (marcada) Modifier.background(tono, forma) else Modifier.border(2.dp, tono, forma)),
            contentAlignment = Alignment.Center,
        ) {
            if (marcada) Icon(painterResource(R.drawable.ic_check), null, Modifier.size(15.dp), tint = Tinta.sobreLima)
        }
    }
}

@Composable
fun TransformingLazyColumnItemScope.FilaTarea(t: Tarea, spec: TransformationSpec, completar: (Boolean) -> Unit, abrir: () -> Unit) {
    Card(
        onClick = abrir,
        modifier = Modifier.fillMaxWidth().transformedHeight(this, spec).heightIn(min = 52.dp),
        transformation = SurfaceTransformation(spec),
        colors = CardDefaults.cardColors(containerColor = Tinta.superficie),
        contentPadding = PaddingValues(end = 14.dp),
    ) {
        Row(Modifier.heightIn(min = 52.dp), verticalAlignment = Alignment.CenterVertically) {
            Casilla(t.completada, completar, "Completar ${t.titulo}", colorApp(t.color))
            Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
                Text(
                    t.titulo,
                    color = if (t.completada) Tinta.tenue else Tinta.texto,
                    textDecoration = if (t.completada) TextDecoration.LineThrough else null,
                    style = MaterialTheme.typography.labelMedium,
                    maxLines = 3, overflow = TextOverflow.Ellipsis,
                )
                t.fechaLimite?.let {
                    Text(
                        fechaCorta(it),
                        color = if (t.vencida()) Tinta.vencida else Tinta.tenue,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
    }
}

/** Botón ancho con icono: navegación y acciones secundarias. */
@Composable
fun TransformingLazyColumnItemScope.FilaBoton(
    texto: String,
    spec: TransformationSpec,
    @DrawableRes icono: Int? = null,
    punto: Color? = null,
    detalle: String? = null,
    activo: Boolean = false,
    alTocar: () -> Unit,
) {
    val tinta = if (activo) Tinta.sobreLima else Tinta.texto
    Card(
        onClick = alTocar,
        modifier = Modifier.fillMaxWidth().transformedHeight(this, spec).heightIn(min = 52.dp),
        transformation = SurfaceTransformation(spec),
        colors = CardDefaults.cardColors(containerColor = if (activo) Tinta.lima else Tinta.superficie),
        contentPadding = PaddingValues(horizontal = 16.dp),
    ) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 52.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icono != null) Icon(painterResource(icono), null, Modifier.size(20.dp), tint = if (activo) tinta else Tinta.texto2)
            if (punto != null) Box(Modifier.size(width = 5.dp, height = 22.dp).background(punto, RoundedCornerShape(3.dp)))
            Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
                Text(texto, color = tinta, style = MaterialTheme.typography.labelMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (detalle != null) Text(detalle, color = if (activo) tinta else Tinta.tenue, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
fun Mensaje(titulo: String, texto: String? = null) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(titulo, style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center)
        if (texto != null) Text(texto, Modifier.padding(top = 4.dp), color = Tinta.tenue, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
    }
}

@Composable
fun NotaPequena(texto: String, color: Color = Tinta.tenue) =
    Text(texto, Modifier.fillMaxWidth().padding(horizontal = 16.dp), color = color, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)

/** Abre la entrada de texto del reloj: voz, teclado o escritura a mano. */
@Composable
fun rememberDictado(pregunta: String, alEscribir: (String) -> Unit): () -> Unit {
    val escribir = rememberUpdatedState(alEscribir)
    val lanzador = rememberLauncherForActivityResult(StartActivityForResult()) { r ->
        if (r.resultCode == Activity.RESULT_OK) {
            RemoteInput.getResultsFromIntent(r.data)?.getCharSequence("texto")
                ?.toString()?.trim()?.ifBlank { null }?.let { escribir.value(it) }
        }
    }
    return {
        val entrada = RemoteInput.Builder("texto").setLabel(pregunta)
            .wearableExtender { setEmojisAllowed(false) }.build()
        lanzador.launch(
            RemoteInputIntentHelper.createActionRemoteInputIntent()
                .also { RemoteInputIntentHelper.putRemoteInputsExtra(it, listOf(entrada)) },
        )
    }
}
