package com.prodo.reloj

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.prodo.reloj.datos.Api
import com.prodo.reloj.datos.ErrorServidor
import com.prodo.reloj.datos.Repositorio
import com.prodo.reloj.ui.fechaCorta
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

@RunWith(RobolectricTestRunner::class)
class RepositorioTest {
    private val s = Servidor()
    private val ctx = ApplicationProvider.getApplicationContext<Context>()

    @After fun cerrar() = s.web.shutdown()

    private fun CoroutineScope.repo(espera: Long = 0) = Repositorio(
        Api(s.url, "clave", ctx.getSharedPreferences("sesion", 0)), ctx.getSharedPreferences("datos", 0),
        CoroutineScope(coroutineContext + SupervisorJob()), espera,
    )

    private suspend fun hasta(cond: () -> Boolean) = withTimeout(5_000) { while (!cond()) delay(10) }

    private fun conTareas() {
        s.porFecha = JSONArray().put(Servidor.tarea("a", "Pagar luz", 0)).put(Servidor.tarea("b", "Renovar licencia", -1))
        s.miDia = JSONArray()
            .put(JSONObject().put("tareas", Servidor.tarea("c", "Leer")))
            .put(JSONObject().put("tareas", Servidor.tarea("a", "Pagar luz", 0)))
            .put(JSONObject().put("tareas", JSONObject.NULL))
    }

    @Test fun `hoy junta vencidas, de hoy y mi dia sin repetir`() = runBlocking {
        conTareas()
        val r = repo()
        r.entrar(" ana@ejemplo.com ", "buena")
        assertEquals(listOf("b", "a", "c"), r.hoy.value!!.map { it.id })
        assertEquals(setOf("a", "c"), r.miDia.value)
    }

    @Test fun `contrasena mala`() = runBlocking {
        val e = runCatching { repo().entrar("ana@ejemplo.com", "mala") }.exceptionOrNull()
        assertEquals("Correo o contraseña incorrectos.", (e as ErrorServidor).message)
    }

    @Test fun `se puede entrar con el nombre de usuario`() = runBlocking {
        conTareas()
        val r = repo()
        r.entrar(" ana ", "buena")
        assertEquals(listOf("b", "a", "c"), r.hoy.value!!.map { it.id })
    }

    @Test fun `usuario con contrasena mala`() = runBlocking {
        val e = runCatching { repo().entrar("ana", "mala") }.exceptionOrNull()
        assertEquals("Usuario o contraseña incorrectos.", (e as ErrorServidor).message)
    }

    @Test fun `sin red se guarda y se envia despues, aunque la app se cierre`() = runBlocking {
        conTareas()
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        s.caido = true
        r.completar(r.tarea("a")!!, true)
        r.crear("Comprar café", LocalDate.now(), null)
        hasta { r.sinRed.value }
        assertEquals(2, r.cola.value.size)

        val otro = repo() // la app se abre de nuevo, todavía sin red
        assertTrue(otro.tarea("a")!!.completada)
        assertTrue(otro.hoy.value!!.any { it.titulo == "Comprar café" })
        assertFalse(otro.cargarHoy())
        assertEquals(2, otro.cola.value.size)

        s.caido = false
        assertTrue(otro.sincronizar())
        assertTrue(otro.cola.value.isEmpty())
        assertTrue(s.escrituras[0].startsWith("PATCH tareas id=eq.a") && "\"completada\":true" in s.escrituras[0])
        assertTrue("\"posicion\":-5" in s.escrituras[1] && "Comprar café" in s.escrituras[1])
    }

    @Test fun `wifi con portal cuenta como sin red`() = runBlocking {
        conTareas()
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        s.portal = true
        assertFalse(r.cargarHoy())
        assertTrue(r.sinRed.value)
        assertEquals(3, r.hoy.value!!.size)
    }

    @Test fun `deshacer a tiempo no avisa al servidor`() = runBlocking {
        conTareas()
        val r = repo(espera = 200)
        r.entrar("ana@ejemplo.com", "buena")
        r.completar(r.tarea("a")!!, true)
        r.completar(r.tarea("a")!!, false)
        delay(500)
        assertTrue(s.escrituras.isEmpty() && r.cola.value.isEmpty())
        assertFalse(r.tarea("a")!!.completada)
    }

    @Test fun `una lectura no borra lo que falta enviar ni lo recien completado`() = runBlocking {
        conTareas()
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        r.completar(r.tarea("a")!!, true)
        hasta { s.escrituras.size == 1 && r.cola.value.isEmpty() }
        s.porFecha = JSONArray().put(Servidor.tarea("b", "Renovar licencia", -1))
        s.miDia = JSONArray()
        r.cargarHoy()
        assertEquals(listOf("b", "a"), r.hoy.value!!.map { it.id }) // "a" sigue, tachada
        r.alOcultar()
        assertEquals(listOf("b"), r.hoy.value!!.map { it.id })
    }

    @Test fun `sin permiso se descarta, avisa y vuelve a como estaba`() = runBlocking {
        conTareas()
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        s.soloLectura = true
        r.completar(r.tarea("a")!!, true)
        hasta { r.aviso.value != null && r.tarea("a")?.completada == false }
        assertTrue(r.cola.value.isEmpty())
    }

    @Test fun `reintentar crear no duplica ni da error`() = runBlocking {
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        s.yaExiste = true
        r.crear("Repetida", null, null)
        hasta { s.escrituras.isNotEmpty() && r.cola.value.isEmpty() }
        assertNull(r.aviso.value)
    }

    @Test fun `token vencido se renueva y si no se puede pide entrar`() = runBlocking {
        conTareas()
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        s.tokenValido = "otro"
        assertTrue(r.cargarHoy())
        assertEquals(1, s.renovaciones)
        s.tokenValido = "otro"
        s.renovarFalla = true
        assertFalse(r.cargarHoy())
        assertNull(r.usuario.value)
        assertNull(r.hoy.value)
    }

    @Test fun `salir borra los datos del reloj`() = runBlocking {
        conTareas()
        val r = repo()
        r.entrar("ana@ejemplo.com", "buena")
        r.salir()
        assertTrue(ctx.getSharedPreferences("sesion", 0).all.isEmpty())
        assertNull(repo().hoy.value)
    }

    @Test fun fechas() {
        val z = ZoneId.of("America/Panama")
        val hoy = LocalDate.of(2026, 12, 23)
        fun f(t: String) = fechaCorta(LocalDateTime.parse(t).atZone(z).toInstant(), z, hoy)
        assertEquals("Hoy", f("2026-12-23T23:59"))
        assertEquals("3:05 p. m.", f("2026-12-23T15:05"))
        assertEquals("12:00 a. m.", f("2026-12-23T00:00"))
        assertEquals("Ayer", f("2026-12-22T10:00"))
        assertEquals("Mañana 9:00 a. m.", f("2026-12-24T09:00"))
        assertEquals("sáb 26 dic", f("2026-12-26T09:00"))
    }
}
