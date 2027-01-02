package com.prodo.app.widgets;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class HorarioNocturnoTest {
    private static boolean a(int h, int m, String desde, String hasta) {
        return HorarioNocturno.activo(h * 60 + m, desde, hasta);
    }

    @Test
    public void franja() {
        assertTrue(a(20, 0, "20:00", "06:00"));
        assertFalse(a(19, 59, "20:00", "06:00"));
        assertTrue(a(5, 59, "20:00", "06:00"));
        assertFalse(a(6, 0, "20:00", "06:00"));
        assertFalse(a(20, 0, "20:00", "20:00"));
        assertTrue(a(13, 0, "13:00", "15:00"));
        assertFalse(a(15, 0, "13:00", "15:00"));
        assertEquals(-1, HorarioNocturno.proximoCambio(0, "07:00", "07:00"));
        assertTrue(HorarioNocturno.proximoCambio(0, "20:00", "06:00") > 0);
    }
}
