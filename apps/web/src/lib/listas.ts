import { armarArbol, type Grupo, type TipoGrupo } from "@prodo/core";

/** Nombre visible de cada tipo (como en Microsoft To Do: listas y grupos de listas). */
export const NOMBRE_TIPO: Record<TipoGrupo, string> = {
  espacio: "Grupo",
  proyecto: "Lista",
  lista: "Lista",
  seccion: "Sección",
};

export const esGrupoDeListas = (g: Pick<Grupo, "tipo">) => g.tipo === "espacio";

export interface DestinoTarea {
  id: string;
  nombre: string;
  /** Grupo de listas al que pertenece (para <optgroup>) */
  grupo: string | null;
}

/**
 * Lugares donde puede ir una tarea, en el orden de la barra lateral: cada lista y, debajo,
 * sus secciones del tablero ("Lista › Sección"). Los grupos de listas no admiten tareas.
 */
export function destinosDeTarea(grupos: Grupo[]): { grupo: string | null; destinos: DestinoTarea[] }[] {
  const bloques: { grupo: string | null; destinos: DestinoTarea[] }[] = [];
  const sueltas: DestinoTarea[] = [];
  const agregarLista = (l: ReturnType<typeof armarArbol>[number], grupo: string | null, a: DestinoTarea[]) => {
    const nombre = `${l.icono ? l.icono + " " : ""}${l.nombre}`;
    a.push({ id: l.id, nombre, grupo });
    for (const s of l.hijos)
      if (s.tipo === "seccion") a.push({ id: s.id, nombre: `${nombre} › ${s.nombre}`, grupo });
  };
  for (const n of armarArbol(grupos.filter((g) => !g.archivado))) {
    if (esGrupoDeListas(n)) {
      const destinos: DestinoTarea[] = [];
      for (const l of n.hijos) if (!esGrupoDeListas(l)) agregarLista(l, n.nombre, destinos);
      if (destinos.length) bloques.push({ grupo: n.nombre, destinos });
    } else if (n.tipo !== "seccion") {
      agregarLista(n, null, sueltas);
    }
  }
  return [{ grupo: null, destinos: sueltas }, ...bloques];
}
