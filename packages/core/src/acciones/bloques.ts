import { z } from "zod";
import {
  definirAccion,
  ErrorAccion,
  revisar,
  TIPOS_BLOQUE,
  zBloqueNuevo,
  zColor,
  zId,
} from "../definicion";
import { nuevoId } from "../utiles";

export const agregarBloques = definirAccion({
  nombre: "agregar_bloques",
  descripcion:
    "Agrega uno o varios bloques a una tarea: al final, o justo después de un bloque (despues_de). " +
    "Tipos: texto, checkbox, titulo, separador. Sirve para añadir pasos o notas a una tarea existente.",
  entrada: z.object({
    tarea_id: zId("la tarea"),
    bloques: z.array(zBloqueNuevo).min(1),
    despues_de: zId("el bloque tras el cual insertar").optional(),
  }),
  async ejecutar({ tarea_id, bloques, despues_de }, { supabase }) {
    const existentes = revisar(
      await supabase
        .from("bloques")
        .select("id, posicion")
        .eq("tarea_id", tarea_id)
        .order("posicion"),
    );
    const nuevos = bloques.map((b) => ({
      id: b.id ?? nuevoId(),
      tarea_id,
      tipo: b.tipo,
      contenido: b.tipo === "separador" ? "" : (b.contenido ?? ""),
      marcado: b.marcado ?? false,
      color: b.color ?? "ninguno",
      nivel: b.nivel ?? 0,
      posicion: 0,
    }));

    let indice = existentes.length;
    if (despues_de) {
      const i = existentes.findIndex((b) => b.id === despues_de);
      if (i === -1) throw new ErrorAccion("Ese bloque no pertenece a la tarea.");
      indice = i + 1;
    }
    // Orden final: existentes[0..indice) + nuevos + existentes[indice..]
    const orden = [
      ...existentes.slice(0, indice).map((b) => b.id),
      ...nuevos.map((b) => b.id),
      ...existentes.slice(indice).map((b) => b.id),
    ];
    const pos = new Map(orden.map((id, i) => [id, i]));
    for (const n of nuevos) n.posicion = pos.get(n.id)!;

    // Se actualizan los que cambian de sitio (también los que quedaron con huecos tras un borrado)
    for (const b of [...existentes].reverse()) {
      if (b.posicion === pos.get(b.id)) continue;
      revisar(
        await supabase
          .from("bloques")
          .update({ posicion: pos.get(b.id)! })
          .eq("id", b.id),
      );
    }
    revisar(await supabase.from("bloques").insert(nuevos));
    return revisar(
      await supabase
        .from("bloques")
        .select("*")
        .in(
          "id",
          nuevos.map((n) => n.id),
        )
        .order("posicion"),
    );
  },
});

export const editarBloque = definirAccion({
  nombre: "editar_bloque",
  descripcion: "Edita un bloque por id: contenido, tipo, color, nivel de sangría (0–3) o marcado.",
  entrada: z.object({
    id: zId("el bloque"),
    contenido: z.string().optional(),
    tipo: z.enum(TIPOS_BLOQUE).optional(),
    color: zColor.optional(),
    nivel: z.number().int().min(0).max(3).optional(),
    marcado: z.boolean().optional(),
  }),
  async ejecutar({ id, ...cambios }, { supabase }) {
    if (Object.keys(cambios).length === 0) throw new ErrorAccion("No hay cambios que aplicar.");
    const r = revisar(await supabase.from("bloques").update(cambios).eq("id", id).select("*"));
    if (r.length === 0) throw new ErrorAccion("No encontré ese bloque o no puedes editarlo.");
    return r[0];
  },
});

export const marcarCheckbox = definirAccion({
  nombre: "marcar_checkbox",
  descripcion: "Marca o desmarca un bloque checkbox por id.",
  entrada: z.object({
    id: zId("el bloque checkbox"),
    marcado: z.boolean().optional().describe("Por defecto true"),
  }),
  async ejecutar({ id, marcado }, { supabase }) {
    const r = revisar(
      await supabase
        .from("bloques")
        .update({ marcado: marcado ?? true })
        .eq("id", id)
        .eq("tipo", "checkbox")
        .select("id, contenido, marcado"),
    );
    if (r.length === 0) throw new ErrorAccion("No encontré ese checkbox o no puedes editarlo.");
    return r[0];
  },
});

export const reordenarBloques = definirAccion({
  nombre: "reordenar_bloques",
  descripcion:
    "Reordena los bloques de una tarea. Pasa la lista completa de ids de bloques en el orden nuevo.",
  entrada: z.object({
    tarea_id: zId("la tarea"),
    ids: z.array(z.guid()).min(1).describe("Ids de todos los bloques, en el orden deseado"),
  }),
  async ejecutar({ tarea_id, ids }, { supabase }) {
    const actuales = revisar(
      await supabase.from("bloques").select("id, posicion").eq("tarea_id", tarea_id),
    );
    const conocidos = new Set(actuales.map((b) => b.id));
    if (ids.some((id) => !conocidos.has(id))) {
      throw new ErrorAccion("Algún id no pertenece a esta tarea.");
    }
    const previa = new Map(actuales.map((b) => [b.id, b.posicion]));
    await Promise.all(
      ids
        .map((id, i) => ({ id, i }))
        .filter(({ id, i }) => previa.get(id) !== i)
        .map(async ({ id, i }) => {
          const r = revisar(
            await supabase.from("bloques").update({ posicion: i }).eq("id", id).select("id"),
          );
          if (r.length === 0) throw new ErrorAccion("No puedes reordenar los bloques de esta tarea.");
        }),
    );
    return { tarea_id, orden: ids };
  },
});

export const borrarBloque = definirAccion({
  nombre: "borrar_bloque",
  descripcion: "Borra un bloque por id.",
  entrada: z.object({ id: zId("el bloque") }),
  async ejecutar({ id }, { supabase }) {
    const r = revisar(await supabase.from("bloques").delete().eq("id", id).select("id"));
    if (r.length === 0) throw new ErrorAccion("No encontré ese bloque o no puedes borrarlo.");
    return { borrado: id };
  },
});
