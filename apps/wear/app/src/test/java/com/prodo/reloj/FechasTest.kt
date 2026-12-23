package com.prodo.reloj

import com.prodo.reloj.ui.cuantoFalta
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Instant

class FechasTest {
    @Test fun `dice en cuanto sonara`() {
        val ahora = Instant.parse("2026-12-23T12:00:00Z")
        fun en(segundos: Long) = cuantoFalta(ahora.plusSeconds(segundos), ahora)
        assertEquals("Sonando ahora", en(0))
        assertEquals("Sonará en 5 min", en(299))
        assertEquals("Sonará en 1 h", en(3600))
        assertEquals("Sonará en 2 h 10 min", en(7800))
        assertEquals("Sonará en 1 día", en(86_400))
        assertEquals("Sonará en 3 días", en(3 * 86_400))
    }
}
