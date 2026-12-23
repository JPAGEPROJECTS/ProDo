package com.prodo.reloj.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.MaterialTheme

/** Tokens "tinta y lima" del tema oscuro (apps/web/src/app/globals.css), sobre negro puro. */
object Tinta {
    val fondo = Color.Black
    val superficie = Color(0xFF1A1A1E)
    val superficieAlta = Color(0xFF222227)
    val texto = Color(0xFFEDEDEF)
    val texto2 = Color(0xFFB4B4BC)
    val tenue = Color(0xFF9A9AA4)
    val lima = Color(0xFFD4F25A)
    val sobreLima = Color(0xFF0B0B0D)
    val vencida = Color(0xFFFF7A59)
    val casilla = Color(0xFF8E8E99)
}

/** Color del enum color_app; null = sin color. */
fun colorApp(nombre: String): Color? = when (nombre) {
    "rojo" -> Color(0xFFFF6B6B)
    "naranja" -> Color(0xFFFF7A59)
    "amarillo" -> Color(0xFFF5B841)
    "verde" -> Color(0xFF4FD1A5)
    "azul" -> Color(0xFF5AB8FF)
    "morado" -> Color(0xFFA78BFA)
    "rosado" -> Color(0xFFF472B6)
    "gris" -> Color(0xFF8A8A94)
    else -> null
}

@Composable
fun TemaReloj(contenido: @Composable () -> Unit) = MaterialTheme(
    colorScheme = ColorScheme(
        primary = Tinta.lima,
        primaryDim = Tinta.lima,
        onPrimary = Tinta.sobreLima,
        background = Tinta.fondo,
        onBackground = Tinta.texto,
        onSurface = Tinta.texto,
        onSurfaceVariant = Tinta.texto2,
        surfaceContainerLow = Tinta.superficie,
        surfaceContainer = Tinta.superficie,
        surfaceContainerHigh = Tinta.superficieAlta,
        outline = Tinta.casilla,
        error = Tinta.vencida,
    ),
    content = contenido,
)
