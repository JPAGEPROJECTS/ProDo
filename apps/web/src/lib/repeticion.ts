import {
  REPETICIONES,
  REPETICIONES_RECORDATORIO,
  type Repeticion,
  type RepeticionRecordatorio,
} from "@prodo/core";

export const NOMBRE_REPETICION: Record<Repeticion, string> = {
  diaria: "Cada día",
  laborables: "Lunes a viernes",
  semanal: "Cada semana",
  mensual: "Cada mes",
  anual: "Cada año",
};

/** Los recordatorios además pueden repetirse cada X minutos u horas. */
export const NOMBRE_REPETICION_RECORDATORIO: Record<RepeticionRecordatorio, string> = {
  minutos: "Cada X minutos",
  horas: "Cada X horas",
  ...NOMBRE_REPETICION,
};

const UNIDAD: Record<Exclude<RepeticionRecordatorio, "laborables">, [string, string]> = {
  minutos: ["minuto", "minutos"],
  horas: ["hora", "horas"],
  diaria: ["día", "días"],
  semanal: ["semana", "semanas"],
  mensual: ["mes", "meses"],
  anual: ["año", "años"],
};

/** Unidad para el campo "Cada": "minuto"/"minutos", "día"/"días"… */
export function unidadRepeticion(r: string, cada = 2) {
  return r in UNIDAD ? UNIDAD[r as keyof typeof UNIDAD][cada === 1 ? 0 : 1] : "";
}

/** "3 veces", "hasta el 24 dic" o null (siempre). */
export function textoDuracion(veces: number | null | undefined, hasta: string | null | undefined) {
  if (veces) return veces === 1 ? "1 vez" : `${veces} veces`;
  if (hasta)
    return `hasta el ${new Date(hasta).toLocaleDateString("es", { day: "numeric", month: "short" })}`;
  return null;
}

/** "Cada día", "Cada 2 semanas", "Cada 5 minutos", "Lunes a viernes"… o null si no se repite. */
export function textoRepeticion(repetir: string | null | undefined, cada = 1): string | null {
  if (!repetir || !(REPETICIONES_RECORDATORIO as readonly string[]).includes(repetir)) return null;
  const r = repetir as RepeticionRecordatorio;
  if (r === "laborables") return NOMBRE_REPETICION.laborables;
  if (r === "minutos" || r === "horas")
    return cada <= 1 ? `Cada ${UNIDAD[r][0]}` : `Cada ${cada} ${UNIDAD[r][1]}`;
  if (cada <= 1) return NOMBRE_REPETICION[r];
  return `Cada ${cada} ${UNIDAD[r][1]}`;
}

export { REPETICIONES, REPETICIONES_RECORDATORIO };
