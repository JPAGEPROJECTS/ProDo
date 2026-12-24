package com.prodo.reloj

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import com.prodo.reloj.datos.Api
import com.prodo.reloj.datos.Recordatorio
import com.prodo.reloj.datos.Repositorio
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSettings
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

@RunWith(RobolectricTestRunner::class)
class NuevasFuncionesTest {
    private val s = Servidor()
    private val ctx = ApplicationProvider.getApplicationContext<Context>()
    private var programados = emptyList<Recordatorio>()

    private fun CoroutineScope.repo() = Repositorio(
        Api(s.url, "clave", ctx.getSharedPreferences("sesion", 0)), ctx.getSharedPreferences("datos", 0),
        this, 0, alCambiarRecordatorios = { programados = it },
    )

    @After fun cerrar() = s.web.shutdown()

    private suspend fun hasta(cond: () -> Boolean) = withTimeout(5_000) { while (!cond()) delay(10) }

    private val zona = ZoneId.of("America/Panama")
    private fun en(texto: String) = ZonedDateTime.parse("$texto-05:00[America/Panama]").toInstant()

    private fun recordatorio(cuando: Instant, repetir: String?, cada: Int = 1, veces: Int? = null, hasta: Instant? = null) =
        Recordatorio("r", "a", "Pagar luz", cuando, repetir, cada, veces, hasta)

    @Test fun `la repeticion sigue las reglas del servidor`() {
        val viernes = en("2026-12-25T08:00:00")
        val ahora = en("2026-12-25T08:00:30")
        fun sig(r: Recordatorio) = r.despuesDeSonar(ahora, zona)?.cuando
        assertNull(sig(recordatorio(viernes, null)))
        assertEquals(en("2026-12-25T08:05:00"), sig(recordatorio(viernes, "minutos", 5)))
        assertEquals(en("2026-12-26T08:00:00"), sig(recordatorio(viernes, "diaria")))
        assertEquals(en("2026-12-28T08:00:00"), sig(recordatorio(viernes, "laborables")))
        assertEquals(en("2027-01-25T08:00:00"), sig(recordatorio(viernes, "mensual")))
        assertNull(sig(recordatorio(viernes, "diaria", veces = 1)))
        assertNull(sig(recordatorio(viernes, "diaria", hasta = viernes)))
    }

    private fun conRecordatorio() {
        s.recordatorios = JSONArray().put(
            JSONObject().put("id", "r1").put("tarea_id", "a").put("cuando", Instant.now().plusSeconds(3600).toString())
                .put("repetir", JSONObject.NULL).put("tareas", JSONObject().put("titulo", "Pagar luz")),
        )
    }

    @Test fun `los recordatorios se sincronizan y se quitan al completar`() = runBlocking {
        conRecordatorio()
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        assertEquals(listOf("Pagar luz"), programados.map { it.titulo })
        r.completarPorId("a")
        assertTrue(programados.isEmpty())
        hasta { r.cola.value.isEmpty() }
        assertTrue(s.escrituras.any { it.startsWith("PATCH tareas") && "\"completada\":true" in it })
    }

    @Test @Config(application = ProDoReloj::class)
    fun `el aviso suena en el reloj con sus dos botones`() {
        val app = ctx.applicationContext as ProDoReloj
        ctx.getSharedPreferences("datos", 0).edit().putString(
            "recordatorios",
            JSONArray().put(recordatorio(Instant.now(), null).aJson()).toString(),
        ).commit()
        AvisoRecordatorio().onReceive(app, Intent("com.prodo.reloj.SONAR").putExtra("id", "r"))
        val aviso = shadowOf(ctx.getSystemService(NotificationManager::class.java)).allNotifications.single()
        assertEquals(listOf("Hecho", "Posponer 10 min"), aviso.actions.map { it.title.toString() })
        assertNotNull(aviso.contentIntent)
        assertNotNull(aviso.fullScreenIntent)
    }

    @Test fun `lo que ya sono no se repite y posponer se guarda`() = runBlocking {
        s.recordatorios = JSONArray().put(
            JSONObject().put("id", "r1").put("tarea_id", "a").put("cuando", Instant.now().minusSeconds(5).toString())
                .put("repetir", JSONObject.NULL).put("tareas", JSONObject().put("titulo", "Pagar luz")),
        )
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        assertNotNull(r.sono("r1"))
        // El servidor todavía la trae con la hora vieja
        r.cargarHoy()
        assertTrue(programados.isEmpty())
        r.posponer("r1", "a", "Pagar luz", 10)
        assertEquals(listOf("p:r1"), repo().alarmas().map { it.id })
        r.completarPorId("a")
        assertTrue(programados.isEmpty())
    }

    @Test fun `un recordatorio creado sin red suena igual y se envia despues`() = runBlocking {
        s.porFecha = JSONArray().put(Servidor.tarea("a", "Pagar luz", 0))
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        s.caido = true
        r.recordar(r.tarea("a")!!, Instant.now().plusSeconds(600))
        hasta { r.sinRed.value }
        assertEquals(listOf("Pagar luz"), programados.map { it.titulo })
        s.caido = false
        // El servidor todavía no lo devuelve en la lectura: no debe perderse
        assertTrue(r.cargarHoy())
        assertTrue(s.escrituras.any { it.startsWith("POST recordatorios") })
        r.quitarRecordatorio(r.recordatorios.value.firstOrNull() ?: return@runBlocking)
        hasta { r.cola.value.isEmpty() }
        assertTrue(programados.isEmpty())
    }

    @Test fun `cambiar la fecha la saca de Hoy y la envia`() = runBlocking {
        s.porFecha = JSONArray().put(Servidor.tarea("a", "Pagar luz", 0, 9, 0))
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        val manana = LocalDate.now().plusDays(1)
        r.cambiarFecha(r.tarea("a")!!, manana)
        assertTrue(r.hoy.value!!.isEmpty())
        // Sigue disponible para el detalle, sin marcarse como hecha y con la misma hora
        val t = r.tarea("a")!!
        assertEquals(false, t.completada)
        assertEquals(manana.atTime(9, 0).atZone(ZoneId.systemDefault()).toInstant(), t.fechaLimite)
        hasta { r.cola.value.isEmpty() }
        assertTrue(s.escrituras.any { it.startsWith("PATCH tareas") && "fecha_limite" in it })
    }

    @Test fun `un punto dictado sin red se guarda y se envia despues`() = runBlocking {
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        r.cargarBloques("a")
        s.caido = true
        r.agregarPunto("a", " Leche ")
        hasta { r.sinRed.value }
        assertEquals(listOf("Leche"), r.bloques.value["a"]!!.map { it.contenido })
        s.caido = false
        assertTrue(r.sincronizar())
        assertTrue(s.escrituras.any { it.startsWith("POST bloques") && "Leche" in it })
    }

    @Test fun `la pantalla completa abre la alarma si tiene permiso de mostrarse encima`() {
        val app = shadowOf(ctx as android.app.Application)
        ShadowSettings.setCanDrawOverlays(false)
        Alarmas.mostrar(ctx, "r", "a", "Pagar luz", true)
        assertNull(app.nextStartedActivity)

        ShadowSettings.setCanDrawOverlays(true)
        Alarmas.mostrar(ctx, "r", "a", "Pagar luz", false)
        assertNull(app.nextStartedActivity)
        Alarmas.mostrar(ctx, "r", "a", "Pagar luz", true)
        assertEquals(AlarmaActivity::class.java.name, app.nextStartedActivity.component?.className)
    }
}
