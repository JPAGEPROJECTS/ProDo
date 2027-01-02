// "Oscuro de noche": franja horaria en la que la app se ve oscura (ajuste de cada equipo).
// Lógica pura. El widget de Android la repite en widgets/HorarioNocturno.java.

export const NOCHE_DESDE = "20:00";
export const NOCHE_HASTA = "06:00";

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export const esHora = (v: unknown): v is string => typeof v === "string" && HORA.test(v);

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));

/** true si `ahora` cae en [desde, hasta). Puede cruzar la medianoche; con horas iguales nunca. */
export function enHorarioNocturno(ahora: Date, desde: string, hasta: string): boolean {
  if (!esHora(desde) || !esHora(hasta)) return false;
  const m = ahora.getHours() * 60 + ahora.getMinutes();
  const d = minutos(desde);
  const h = minutos(hasta);
  return d <= h ? m >= d && m < h : m >= d || m < h;
}

/** "20:00" → "8:00 p. m." */
export function hora12(hora: string): string {
  if (!esHora(hora)) return hora;
  const h = Number(hora.slice(0, 2));
  return `${h % 12 || 12}:${hora.slice(3)} ${h < 12 ? "a. m." : "p. m."}`;
}
