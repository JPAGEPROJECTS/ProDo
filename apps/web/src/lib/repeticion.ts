import { REPETICIONES, type Repeticion } from "@prodo/core";

export const NOMBRE_REPETICION: Record<Repeticion, string> = {
  diaria: "Cada día",
  laborables: "Lunes a viernes",
  semanal: "Cada semana",
  mensual: "Cada mes",
  anual: "Cada año",
};

const UNIDAD: Record<Exclude<Repeticion, "laborables">, [string, string]> = {
  diaria: ["día", "días"],
  semanal: ["semana", "semanas"],
  mensual: ["mes", "meses"],
  anual: ["año", "años"],
};

/** "Cada día", "Cada 2 semanas", "Lunes a viernes"… o null si no se repite. */
export function textoRepeticion(repetir: string | null | undefined, cada = 1): string | null {
  if (!repetir || !(REPETICIONES as readonly string[]).includes(repetir)) return null;
  const r = repetir as Repeticion;
  if (r === "laborables" || cada <= 1) return NOMBRE_REPETICION[r];
  return `Cada ${cada} ${UNIDAD[r][1]}`;
}

export { REPETICIONES };
