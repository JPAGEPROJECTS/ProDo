package com.prodo.reloj

import com.prodo.reloj.datos.Actualizador
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class ActualizadorTest {
    private val s = Servidor()
    private var recibido: String? = null

    private fun actualizador(instalada: Long = 100) =
        Actualizador(s.url, instalada) { apk, _ -> recibido = apk.reader().readText() }

    @After fun cerrar() = s.web.shutdown()

    @Test fun `solo avisa si la publicada es mas nueva`() = runBlocking {
        val a = actualizador()
        a.buscar()
        assertFalse(a.estado.value.hayNueva)
        s.version = 100
        a.buscar()
        assertFalse(a.estado.value.hayNueva)
        s.version = 101
        a.buscar()
        assertTrue(a.estado.value.hayNueva)
    }

    @Test fun `descarga el apk y lo entrega`() = runBlocking {
        val a = actualizador()
        a.actualizar()
        assertEquals("apk", recibido)
    }

    @Test fun `sin red o sin permiso lo explica y deja reintentar`() = runBlocking {
        val sinPermiso = Actualizador(s.url, 100) { _, _ -> throw SecurityException() }
        sinPermiso.actualizar()
        assertEquals("Falta el permiso de instalar. Se da una vez desde la PC.", sinPermiso.estado.value.aviso)
        assertFalse(sinPermiso.estado.value.ocupado)
        s.caido = true
        val a = actualizador()
        a.actualizar()
        assertEquals("No se pudo descargar. Revisa la conexión.", a.estado.value.aviso)
    }
}
