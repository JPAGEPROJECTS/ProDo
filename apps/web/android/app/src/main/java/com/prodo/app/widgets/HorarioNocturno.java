package com.prodo.app.widgets;

import java.util.Calendar;

/** "Oscuro de noche": franja [desde, hasta). La misma regla que packages/core/src/noche.ts. */
public final class HorarioNocturno {
    private HorarioNocturno() {}

    /** Minutos desde medianoche de "HH:MM", o -1 si no es una hora. */
    static int minutos(String hora) {
        if (hora == null || !hora.matches("([01]\\d|2[0-3]):[0-5]\\d")) return -1;
        return Integer.parseInt(hora.substring(0, 2)) * 60 + Integer.parseInt(hora.substring(3));
    }

    static boolean activo(int ahora, String desde, String hasta) {
        int d = minutos(desde);
        int h = minutos(hasta);
        if (d < 0 || h < 0) return false;
        return d <= h ? ahora >= d && ahora < h : ahora >= d || ahora < h;
    }

    public static boolean activoAhora(String desde, String hasta) {
        Calendar c = Calendar.getInstance();
        return activo(c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE), desde, hasta);
    }

    /** Próximo momento (epoch ms) en que empieza o termina la franja, o -1 si nunca cambia. */
    static long proximoCambio(long ahora, String desde, String hasta) {
        int d = minutos(desde);
        int h = minutos(hasta);
        if (d < 0 || h < 0 || d == h) return -1;
        long a = siguiente(ahora, d);
        long b = siguiente(ahora, h);
        return Math.min(a, b);
    }

    private static long siguiente(long ahora, int minuto) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(ahora);
        c.set(Calendar.HOUR_OF_DAY, minuto / 60);
        c.set(Calendar.MINUTE, minuto % 60);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        if (c.getTimeInMillis() <= ahora) c.add(Calendar.DAY_OF_MONTH, 1);
        return c.getTimeInMillis();
    }
}
