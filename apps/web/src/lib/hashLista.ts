// "#Lista" al escribir una tarea: elige la lista (o la crea si no existe).
import type { Grupo } from "@prodo/core";

/** Para comparar sin mayúsculas ni tildes. */
export function normalizar(t: string) {
  return t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** El "#algo" que se está escribiendo al final del texto (null si no hay). */
export function hashActual(texto: string): string | null {
  const m = texto.match(/(?:^|\s)#([^\s#]*)$/);
  return m ? m[1] : null;
}

/** Quita el "#algo" del final del texto. */
export function quitarHashActual(texto: string) {
  return texto.replace(/(?:^|\s)#[^\s#]*$/, "").trimEnd();
}

/** Solo las listas (las que pueden tener tareas). */
export function listasDe(grupos: Grupo[]) {
  return grupos.filter((g) => g.tipo === "lista" || g.tipo === "proyecto");
}

/** Listas que coinciden con lo escrito: primero las que empiezan igual. */
export function listasCompatibles(grupos: Grupo[], consulta: string, max = 6) {
  const q = normalizar(consulta);
  const listas = listasDe(grupos);
  if (!q) return listas.slice(0, max);
  const empiezan = listas.filter((g) => normalizar(g.nombre).startsWith(q));
  const contienen = listas.filter(
    (g) => !normalizar(g.nombre).startsWith(q) && normalizar(g.nombre).includes(q),
  );
  return [...empiezan, ...contienen].slice(0, max);
}

export function listaExacta(grupos: Grupo[], nombre: string) {
  const q = normalizar(nombre);
  return listasDe(grupos).find((g) => normalizar(g.nombre) === q);
}

/**
 * Saca los "#Nombre" del título (el último manda). Devuelve el título limpio y el nombre.
 * "Llamar a Ana #SIGMA" → { titulo: "Llamar a Ana", lista: "SIGMA" }
 */
export function extraerHash(texto: string): { titulo: string; lista: string | null } {
  let lista: string | null = null;
  const titulo = texto
    .replace(/(^|\s)#([^\s#]+)/g, (_, espacio: string, nombre: string) => {
      lista = nombre;
      return espacio;
    })
    .replace(/\s{2,}/g, " ")
    .trim();
  return { titulo, lista };
}
