package com.prodo.reloj

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.wear.protolayout.DeviceParametersBuilders
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import com.prodo.reloj.datos.Tarea
import com.prodo.reloj.superficies.tileHoy
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class TileTest {
    private val equipo = DeviceParameters.Builder()
        .setScreenWidthDp(192).setScreenHeightDp(192).setScreenDensity(2f)
        .setScreenShape(DeviceParametersBuilders.SCREEN_SHAPE_ROUND).build()

    private fun armar(tareas: List<Tarea>, sesion: Boolean) =
        tileHoy(ApplicationProvider.getApplicationContext<Context>(), equipo, tareas, sesion).toLayoutElementProto().toString()

    @Test fun `muestra las dos primeras`() {
        val t = armar(listOf(Tarea("1", "Uno"), Tarea("2", "Dos"), Tarea("3", "Tres")), true)
        assertTrue("Uno" in t && "Dos" in t && "Nueva" in t)
        assertFalse("Tres" in t)
    }

    @Test fun `vacio y sin sesion`() {
        assertTrue("Todo listo" in armar(emptyList(), true))
        assertTrue("Entrar" in armar(emptyList(), false))
    }
}
