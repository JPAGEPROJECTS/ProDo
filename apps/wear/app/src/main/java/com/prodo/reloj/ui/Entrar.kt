package com.prodo.reloj.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import com.prodo.reloj.R
import com.prodo.reloj.datos.ErrorServidor
import com.prodo.reloj.datos.Repositorio
import com.prodo.reloj.datos.SinRed
import kotlinx.coroutines.launch

@Composable
fun Entrar(repo: Repositorio) {
    var correo by rememberSaveable { mutableStateOf("") }
    // Sin rememberSaveable: la contraseña no se guarda en el estado de la actividad
    var contrasena by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var entrando by remember { mutableStateOf(false) }
    val alcance = rememberCoroutineScope()
    val estado = rememberTransformingLazyColumnState()

    fun entrar() {
        if (entrando || correo.isBlank() || contrasena.isEmpty()) return
        entrando = true
        error = null
        alcance.launch {
            try {
                repo.entrar(correo, contrasena)
            } catch (_: SinRed) {
                error = "Sin conexión. Revisa el Wi-Fi o el Bluetooth del reloj."
            } catch (e: ErrorServidor) {
                error = e.message
            } finally {
                entrando = false
            }
        }
    }

    ScreenScaffold(estado, edgeButton = {
        EdgeButton(onClick = ::entrar, enabled = !entrando && correo.isNotBlank() && contrasena.isNotEmpty()) {
            Text(if (entrando) "Entrando" else "Entrar", fontWeight = FontWeight.SemiBold)
        }
    }) { margen ->
        TransformingLazyColumn(state = estado, contentPadding = margen) {
            item {
                Box(Modifier.fillMaxWidth().padding(bottom = 4.dp), contentAlignment = Alignment.Center) {
                    Box(Modifier.size(34.dp).background(Tinta.lima, RoundedCornerShape(11.dp)), contentAlignment = Alignment.Center) {
                        Icon(painterResource(R.drawable.ic_check), "ProDo", Modifier.size(21.dp), tint = Tinta.sobreLima)
                    }
                }
            }
            if (!repo.configurado) item { Mensaje("Falta el servidor", "Compila la app con apps/web/.env.apk.") }
            error?.let { item { NotaPequena(it, Tinta.vencida) } }
            item { Campo("Correo o usuario", correo, { correo = it.trim() }, KeyboardType.Email, ImeAction.Next) {} }
            item { Campo("Contraseña", contrasena, { contrasena = it }, KeyboardType.Password, ImeAction.Done, ::entrar) }
        }
    }
}

@Composable
private fun Campo(etiqueta: String, valor: String, cambiar: (String) -> Unit, tipo: KeyboardType, accion: ImeAction, alTerminar: () -> Unit) {
    BasicTextField(
        value = valor, onValueChange = cambiar, singleLine = true,
        modifier = Modifier.fillMaxWidth().semantics { contentDescription = etiqueta },
        textStyle = MaterialTheme.typography.bodyMedium.copy(color = Tinta.texto),
        cursorBrush = SolidColor(Tinta.lima),
        visualTransformation = if (tipo == KeyboardType.Password) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(keyboardType = tipo, imeAction = accion, autoCorrectEnabled = false),
        keyboardActions = KeyboardActions(onDone = { alTerminar() }),
        decorationBox = { campo ->
            Box(Modifier.fillMaxWidth().background(Tinta.superficie, RoundedCornerShape(18.dp)).padding(horizontal = 16.dp, vertical = 15.dp)) {
                if (valor.isEmpty()) Text(etiqueta, color = Tinta.tenue, style = MaterialTheme.typography.bodyMedium)
                campo()
            }
        },
    )
}
