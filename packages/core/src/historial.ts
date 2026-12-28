// Cambios en los bloques de una tarea: qué acciones mandar y cómo deshacer y rehacer.
import type { Bloque } from "./consultas";

const CAMPOS = ["contenido", "tipo", "color", "nivel", "marcado"] as const;

export interface Paso {
  antes: Record<string, Bloque | null>;
  despues: Record<string, Bloque | null>;
  ordenAntes: string[];
  ordenDespues: string[];
}

export interface Operacion {
  nombre: "agregar_bloques" | "editar_bloque" | "borrar_bloque" | "reordenar_bloques";
  args: Record<string, unknown>;
}

const distintos = (a: Bloque, b: Bloque) => CAMPOS.some((c) => a[c] !== b[c]);
const igualOrden = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Lo que cambió entre dos listas de bloques, o null si nada. */
export function diferencia(previos: Bloque[], nuevos: Bloque[]): Paso | null {
  const p = new Map(previos.map((b) => [b.id, b]));
  const n = new Map(nuevos.map((b) => [b.id, b]));
  const paso: Paso = {
    antes: {},
    despues: {},
    ordenAntes: previos.map((b) => b.id),
    ordenDespues: nuevos.map((b) => b.id),
  };
  for (const id of new Set([...p.keys(), ...n.keys()])) {
    const a = p.get(id);
    const d = n.get(id);
    if (a && d && !distintos(a, d)) continue;
    paso.antes[id] = a ?? null;
    paso.despues[id] = d ?? null;
  }
  return Object.keys(paso.antes).length || !igualOrden(paso.ordenAntes, paso.ordenDespues) ? paso : null;
}

/** Inserta un id junto a sus vecinos según el orden de referencia. */
function insertar(lista: Bloque[], b: Bloque, orden: string[]) {
  for (let i = orden.indexOf(b.id) - 1; i >= 0; i--) {
    const j = lista.findIndex((x) => x.id === orden[i]);
    if (j >= 0) return void lista.splice(j + 1, 0, b);
  }
  lista.unshift(b);
}

/** Vuelve al "antes" (deshacer) o al "despues" (rehacer) sin tocar lo que el paso no cambió. */
export function aplicarPaso(actuales: Bloque[], paso: Paso, lado: "antes" | "despues"): Bloque[] {
  const otro = lado === "antes" ? "despues" : "antes";
  const orden = lado === "antes" ? paso.ordenAntes : paso.ordenDespues;
  const ordenOtro = lado === "antes" ? paso.ordenDespues : paso.ordenAntes;
  let lista = [...actuales];
  for (const [id, objetivo] of Object.entries(paso[lado])) {
    const origen = paso[otro][id];
    const i = lista.findIndex((b) => b.id === id);
    if (!objetivo) {
      if (i >= 0) lista.splice(i, 1);
    } else if (i >= 0) {
      const cambios = Object.fromEntries(
        CAMPOS.filter((c) => !origen || origen[c] !== objetivo[c]).map((c) => [c, objetivo[c]]),
      );
      lista[i] = { ...lista[i]!, ...cambios };
    } else if (!origen) {
      // Lo había borrado este paso: vuelve. (Si lo borró otra persona, no se resucita.)
      insertar(lista, objetivo, orden);
    }
  }
  const comunes = new Set(orden.filter((id) => ordenOtro.includes(id)));
  const reordenado = !igualOrden(
    orden.filter((id) => comunes.has(id)),
    ordenOtro.filter((id) => comunes.has(id)),
  );
  if (reordenado) {
    const conocidos = lista.filter((b) => orden.includes(b.id)).sort((a, b) => orden.indexOf(a.id) - orden.indexOf(b.id));
    lista = lista.map((b) => (orden.includes(b.id) ? conocidos.shift()! : b));
  }
  return lista.map((b, posicion) => (b.posicion === posicion ? b : { ...b, posicion }));
}

/** Las acciones, en orden, que llevan la base de `previos` a `nuevos`. */
export function operaciones(tareaId: string, previos: Bloque[], nuevos: Bloque[]): Operacion[] {
  const p = new Map(previos.map((b) => [b.id, b]));
  const n = new Set(nuevos.map((b) => b.id));
  const ops: Operacion[] = [];
  const servidor = previos.map((b) => b.id).filter((id) => n.has(id));
  for (const b of previos) if (!n.has(b.id)) ops.push({ nombre: "borrar_bloque", args: { id: b.id } });
  nuevos.forEach((b, i) => {
    const a = p.get(b.id);
    if (a) {
      if (distintos(a, b)) {
        const cambios = Object.fromEntries(CAMPOS.filter((c) => a[c] !== b[c]).map((c) => [c, b[c]]));
        ops.push({ nombre: "editar_bloque", args: { id: b.id, ...cambios } });
      }
      return;
    }
    const anterior = nuevos[i - 1]?.id;
    const { id, tipo, contenido, marcado, color, nivel } = b;
    ops.push({
      nombre: "agregar_bloques",
      args: {
        tarea_id: tareaId,
        bloques: [{ id, tipo, contenido, marcado, color, nivel }],
        ...(anterior ? { despues_de: anterior } : {}),
      },
    });
    servidor.splice(anterior ? servidor.indexOf(anterior) + 1 : servidor.length, 0, id);
  });
  const orden = nuevos.map((b) => b.id);
  if (orden.length && !igualOrden(servidor, orden))
    ops.push({ nombre: "reordenar_bloques", args: { tarea_id: tareaId, ids: orden } });
  return ops;
}
