// Quién participa en cada tarea compartida, para pintar avatares en filas y en el editor.
// Funciones puras; los hooks (useMapaCompartidos, useParticipacion) están en datos.ts.
import { type Grupo, type MapaCompartidos, type PersonaPublica, type Tarea } from "@prodo/core";

export type Participacion =
  /** Me la compartió otra persona (directo o por una lista suya). */
  | {
      tipo: "recibida";
      dueno: PersonaPublica | null;
      rol: "lector" | "editor" | null;
      /** true si llega por una lista compartida (no por la tarea en sí). */
      porLista: boolean;
    }
  /** Es mía y la compartí con estas personas (directo o porque su lista está compartida). */
  | { tipo: "enviada"; personas: PersonaPublica[]; porLista: boolean };

/** El grupo y todos sus padres (una lista compartida dentro de un grupo compartido). */
function cadenaDeGrupos(grupoId: string | null, grupos: Grupo[]) {
  const ids: string[] = [];
  let g = grupos.find((x) => x.id === grupoId);
  while (g && ids.length < 10) {
    ids.push(g.id);
    g = g.padre_id ? grupos.find((x) => x.id === g!.padre_id) : undefined;
  }
  return ids;
}

/** Ids de mis grupos compartidos y sus listas de adentro (para la vista "Compartidas"). */
export function misGruposCompartidos(mapa: MapaCompartidos, grupos: Grupo[], uid: string) {
  const directos = new Set(
    mapa.filas.filter((f) => f.grupo_id).map((f) => f.grupo_id as string),
  );
  return grupos
    .filter((g) => g.dueno_id === uid)
    .filter((g) => cadenaDeGrupos(g.id, grupos).some((id) => directos.has(id)))
    .map((g) => g.id);
}

export function participacion(
  tarea: Pick<Tarea, "id" | "dueno_id" | "grupo_id">,
  mapa: MapaCompartidos | undefined,
  grupos: Grupo[],
  uid: string | undefined,
): Participacion | null {
  if (!mapa || !uid) return null;
  const persona = (id: string) => mapa.personas.find((p) => p.id === id) ?? null;
  const cadena = cadenaDeGrupos(tarea.grupo_id, grupos);
  const filas = mapa.filas.filter(
    (f) => f.tarea_id === tarea.id || (f.grupo_id && cadena.includes(f.grupo_id)),
  );
  const mia = filas.find((f) => f.usuario_id === uid);
  const porLista = !filas.some((f) => f.tarea_id === tarea.id);
  // En una lista, la persona que importa es la dueña de la lista (aunque otra haya creado la tarea)
  const duenoLista = grupos.find((g) => g.id === tarea.grupo_id)?.dueno_id;
  const deQuien = porLista && duenoLista ? duenoLista : tarea.dueno_id;
  if (deQuien !== uid)
    return { tipo: "recibida", dueno: persona(deQuien), rol: mia?.rol ?? null, porLista };
  const ids = [...new Set(filas.map((f) => f.usuario_id).filter((id) => id !== uid))];
  if (!ids.length) return null;
  return {
    tipo: "enviada",
    porLista,
    personas: ids.map(persona).filter((p): p is PersonaPublica => Boolean(p)),
  };
}

export function nombreCorto(p: PersonaPublica | null | undefined) {
  if (!p) return "Alguien";
  return (p.nombre?.trim() || (p.usuario ? `@${p.usuario}` : p.correo.split("@")[0])).split(" ")[0];
}

export function nombreDe(p: PersonaPublica | null | undefined) {
  if (!p) return "Alguien";
  return p.nombre?.trim() || (p.usuario ? `@${p.usuario}` : p.correo);
}
