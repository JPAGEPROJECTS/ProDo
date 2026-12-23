package com.prodo.reloj.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text

@Composable
fun PantallaAlarma(titulo: String, hecho: () -> Unit, posponer: () -> Unit, cerrar: () -> Unit) = TemaReloj {
    Column(
        Modifier.fillMaxSize().background(Tinta.fondo).padding(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            titulo, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis,
        )
        @Composable
        fun boton(texto: String, fondo: androidx.compose.ui.graphics.Color, tinta: androidx.compose.ui.graphics.Color, alTocar: () -> Unit) =
            Button(
                onClick = alTocar,
                modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                colors = ButtonDefaults.buttonColors(containerColor = fondo, contentColor = tinta),
            ) { Text(texto, Modifier.fillMaxWidth(), textAlign = TextAlign.Center) }
        boton("Hecho", Tinta.lima, Tinta.sobreLima, hecho)
        boton("Posponer 10 min", Tinta.superficieAlta, Tinta.texto, posponer)
        boton("Cerrar", Tinta.superficie, Tinta.texto2, cerrar)
    }
}
