import { z } from "zod";
import {
  definirAccion,
  ErrorAccion,
  revisar,
  revisarQuiza,
  zBloqueNuevo,
  zFecha,
  zId,
  type BloqueNuevo,
} from "../definicion";
import { crearTarea, verTarea } from "./tareas";

export const listarPlantillas = definirAccion({
  nombre: "listar_plantillas",
  descripcion: "Lista las plantillas de tareas del usuario (nombre, título, color y bloques).",
  entrada: z.object({}),
  async ejecutar(_a, { supabase }) {
    return revisar(
      await supabase.from("plantillas").select("*").order("nombre"),
    );
  },
});

export const guardarPlantilla = definirAccion({
  nombre: "guardar_plantilla",
  descripcion:
    "Guarda una tarea existente como plantilla (título, color y todos sus bloques, con las casillas desmarcadas) " +
    "para crear tareas iguales después con crear_desde_plantilla.",
  entrada: z.object({
    tarea_id: zId("la tarea que sirve de modelo"),
    nombre: z.string().min(1).max(80).optional().describe("Nombre de la plantilla (por defecto, el título)"),
  }),
  async ejecutar({ tarea_id, nombre }, ctx) {
    const t = (await verTarea.ejecutar({ id: tarea_id }, ctx)) as {
      titulo: string;
      color: string;
      bloques: { tipo: BloqueNuevo["tipo"]; contenido: string; color: string; nivel: number }[];
    };
    const bloques = t.bloques.map((b) => ({
      tipo: b.tipo,
      contenido: b.contenido,
      marcado: false,
      color: b.color,
      nivel: b.nivel,
    }));
    return revisar(
      await ctx.supabase
        .from("plantillas")
        .insert({
          dueno_id: ctx.usuarioId,
          nombre: (nombre ?? t.titulo).slice(0, 80),
          titulo: t.titulo,
          color: t.color as never,
          bloques,
        })
        .select("*")
        .single(),
    );
  },
});

export const crearDesdePlantilla = definirAccion({
  nombre: "crear_desde_plantilla",
  descripcion:
    "Crea una tarea nueva a partir de una plantilla del usuario, con sus bloques. Se puede cambiar el título, " +
    "el grupo y la fecha límite.",
  entrada: z.object({
    plantilla_id: zId("la plantilla"),
    titulo: z.string().min(1).optional().describe("Título (por defecto, el de la plantilla)"),
    grupo_id: zId("el grupo donde va").optional(),
    fecha_limite: zFecha.optional(),
  }),
  async ejecutar({ plantilla_id, titulo, grupo_id, fecha_limite }, ctx) {
    const p = revisarQuiza(
      await ctx.supabase.from("plantillas").select("*").eq("id", plantilla_id).maybeSingle(),
    );
    if (!p) throw new ErrorAccion("No encontré esa plantilla.");
    const bloques = z.array(zBloqueNuevo).catch([]).parse(p.bloques);
    return crearTarea.ejecutar(
      {
        titulo: titulo ?? (p.titulo || p.nombre),
        grupo_id,
        fecha_limite,
        color: p.color,
        bloques: bloques.map(({ id: _id, ...b }) => b),
      },
      ctx,
    );
  },
});

export const borrarPlantilla = definirAccion({
  nombre: "borrar_plantilla",
  descripcion:
    "Borra una plantilla por id (las tareas creadas con ella no cambian). " +
    "IMPORTANTE: confirma con el usuario antes de llamarla.",
  requiereConfirmacion: true,
  entrada: z.object({ id: zId("la plantilla") }),
  async ejecutar({ id }, { supabase }) {
    const r = revisar(await supabase.from("plantillas").delete().eq("id", id).select("id"));
    if (r.length === 0) throw new ErrorAccion("No encontré esa plantilla.");
    return { borrada: id };
  },
});
