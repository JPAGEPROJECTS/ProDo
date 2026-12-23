package com.prodo.reloj

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
import androidx.test.core.app.ApplicationProvider
import androidx.wear.compose.material3.AppScaffold
import com.prodo.reloj.datos.Actualizador
import com.prodo.reloj.datos.Api
import com.prodo.reloj.datos.Repositorio
import com.prodo.reloj.ui.AppReloj
import com.prodo.reloj.ui.Nueva
import com.prodo.reloj.ui.TemaReloj
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** Recorre las pantallas como lo haría una persona y guarda capturas en build/capturas. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w225dp-h225dp-round-watch-xhdpi")
class CapturasTest {
    @get:Rule val regla = createComposeRule()
    private val s = Servidor()
    private val ctx = ApplicationProvider.getApplicationContext<Context>()
    private val repo by lazy {
        Repositorio(
            Api(s.url, "clave", ctx.getSharedPreferences("sesion", 0)), ctx.getSharedPreferences("datos", 0),
            CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate), 60_000,
        )
    }

    @After fun cerrar() = s.web.shutdown()

    private fun foto(nombre: String) {
        regla.waitForIdle()
        val b = regla.onRoot().captureToImage().asAndroidBitmap()
        val f = File(System.getProperty("capturas")!!, "$nombre.png").apply { parentFile!!.mkdirs() }
        f.outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun esperar(texto: String) = regla.waitUntil(8_000) {
        regla.onAllNodes(androidx.compose.ui.test.hasText(texto)).fetchSemanticsNodes().isNotEmpty()
    }

    private fun subir() = regla.onRoot().performTouchInput { swipeUp(startY = height * .8f, endY = height * .15f) }

    private fun datos() {
        s.porFecha = JSONArray()
            .put(Servidor.tarea("a", "Renovar la licencia de conducir", -1, color = "rojo"))
            .put(Servidor.tarea("b", "Enviar avance del ERP a Arel Food", 0, 23, 30, "azul"))
            .put(Servidor.tarea("c", "Comprar café", 0))
        s.miDia = JSONArray().put(JSONObject().put("tareas", Servidor.tarea("d", "Estudiar portugués", color = "verde")))
        s.grupos = JSONArray()
            .put(Servidor.grupo("l1", "Casa", color = "amarillo"))
            .put(Servidor.grupo("e1", "UTP", "espacio"))
            .put(Servidor.grupo("l2", "Trabajo de graduación", padre = "e1", color = "morado"))
            .put(Servidor.grupo("s1", "En curso", "seccion", padre = "l2"))
        s.deLista = JSONArray().put(Servidor.tarea("e", "Pedir firma del asesor", 1, 9, 0, grupo = "l2"))
            .put(Servidor.tarea("f", "Corregir el marco teórico", grupo = "s1", color = "naranja"))
        s.bloques = JSONArray()
            .put(Servidor.bloque("b1", "texto", "Antes de las 5 en la tienda de siempre."))
            .put(Servidor.bloque("b2", "checkbox", "Café molido", true))
            .put(Servidor.bloque("b3", "checkbox", "Filtros de papel"))
    }

    private fun recorrer(t: String) {
        datos()
        regla.setContent { AppReloj(repo) }
        foto("$t-1-entrar")
        runBlocking { repo.entrar("ana@ejemplo.com", "buena") }
        esperar("Renovar la licencia de conducir")
        foto("$t-2-hoy")
        subir()
        foto("$t-3-hoy-abajo")
        regla.onNodeWithContentDescription("Completar Comprar café").performClick()
        foto("$t-4-hoy-completada")
        regla.onNodeWithText("Comprar café").performClick()
        esperar("Filtros de papel")
        foto("$t-5-detalle")
        subir()
        foto("$t-6-detalle-abajo")
    }

    @Test fun grande() = recorrer("225")

    @Test @Config(qualifiers = "w192dp-h192dp-round-watch-xhdpi")
    fun chico() = recorrer("192")

    @Test fun listas() {
        datos()
        runBlocking { repo.entrar("ana@ejemplo.com", "buena"); repo.cargarGrupos() }
        regla.setContent { AppReloj(repo) }
        esperar("Renovar la licencia de conducir")
        repeat(3) { subir() }
        foto("225-7-hoy-final")
        regla.onNodeWithText("Listas").performClick()
        esperar("Casa")
        foto("225-8-listas")
        subir()
        regla.onNodeWithText("Trabajo de graduación").performClick()
        esperar("Pedir firma del asesor")
        foto("225-9-lista")
    }

    @Test fun proximasYDetalle() {
        datos()
        runBlocking { repo.entrar("ana@ejemplo.com", "buena") }
        s.porFecha = JSONArray()
            .put(Servidor.tarea("g", "Pagar internet", 1, 9, 0))
            .put(Servidor.tarea("h", "Entregar informe", 3))
        regla.setContent { AppReloj(repo) }
        repeat(3) { subir() }
        regla.onNodeWithText("Próximas").performClick()
        esperar("Entregar informe")
        foto("225-13-proximas")
        regla.onNodeWithText("Pagar internet").performClick()
        esperar("Recordarme")
        repeat(2) { subir() }
        foto("225-14-cambiar-fecha")
    }

    @Test fun recordarmeYAlarma() {
        datos()
        runBlocking { repo.entrar("ana@ejemplo.com", "buena") }
        regla.setContent { TemaReloj { AppScaffold { com.prodo.reloj.ui.Recordar(repo, "a") {} } } }
        foto("225-15-recordarme")
    }

    @Test fun alarma() {
        regla.setContent { com.prodo.reloj.ui.PantallaAlarma("Renovar la licencia de conducir", {}, {}, {}) }
        foto("225-16-alarma")
    }

    @Test @Config(qualifiers = "w192dp-h192dp-round-watch-xhdpi")
    fun alarmaChica() {
        regla.setContent { com.prodo.reloj.ui.PantallaAlarma("Renovar la licencia de conducir", {}, {}, {}) }
        foto("192-16-alarma")
    }

    @Test fun hayVersionNueva() {
        datos()
        s.version = 200
        val actualizador = Actualizador(s.url, 100) { _, _ -> }
        runBlocking { repo.entrar("ana@ejemplo.com", "buena") }
        regla.setContent { AppReloj(repo, actualizador = actualizador) }
        esperar("Actualizar")
        foto("225-12-actualizar")
    }

    @Test fun nuevaYSinRed() {
        runBlocking { repo.entrar("ana@ejemplo.com", "buena") }
        s.caido = true
        runBlocking { repo.cargarHoy() }
        regla.setContent { TemaReloj { AppScaffold { Nueva(repo, "hoy") {} } } }
        foto("225-10-nueva")
    }

    @Test fun vacioSinRed() {
        runBlocking { repo.entrar("ana@ejemplo.com", "buena") }
        s.caido = true
        regla.setContent { AppReloj(repo) }
        esperar("Sin conexión")
        foto("225-11-vacio")
    }
}
