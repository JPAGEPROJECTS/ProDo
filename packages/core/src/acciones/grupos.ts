import { z } from "zod";
import {
  definirAccion,
  ErrorAccion,
  revisar,
  revisarQuiza,
  DESCRIPCION_TIPOS_GRUPO,
  TIPOS_GRUPO_ELEGIBLES,
  zColor,
  zFondo,
  zId,
} from "../definicion";
import { nuevoId } from "../utiles";

export const listarGrupos = definirAccion({
  nombre: "listar_grupos",
  descripcion:
    "Lista las listas de tareas, los grupos de listas (tipo espacio) y las secciones del tablero que el usuario puede ver, " +
    "propios y compartidos. Cada uno trae su tipo y su padre_id (la lista dentro de su grupo, la sección dentro de su lista). " +
    "Úsala para encontrar el id de una lista o de un grupo por su nombre.",
  soloLectura: true,
  entrada: z.object({
    incluir_archivados: z
      .boolean()
      .optional()
      .describe("Incluir grupos archivados (por defecto no)"),
  }),
  async ejecutar(args, { supabase }) {
    let q = supabase.from("grupos").select("*").order("posicion").order("creado_en");
    if (!args.incluir_archivados) q = q.eq("archivado", false);
    return revisar(await q);
  },
});

export const crearGrupo = definirAccion({
  nombre: "crear_grupo",
  descripcion:
    "Crea una lista de tareas (por defecto) o, con tipo espacio, un grupo de listas, como en Microsoft To Do. " +
    "Para meter una lista en un grupo pasa padre_id con el id del grupo (búscalo antes con listar_grupos). " +
    "Los grupos van siempre en la raíz y solo contienen listas; las tareas van en listas.",
  entrada: z.object({
    id: z.guid().optional().describe("Opcional: id propio para el grupo (normalmente se omite)"),
    nombre: z.string().min(1).describe("Nombre de la lista o del grupo"),
    tipo: z.enum(TIPOS_GRUPO_ELEGIBLES).optional().describe(DESCRIPCION_TIPOS_GRUPO),
    padre_id: zId("el grupo que contiene la lista (o la lista, para una sección)").optional(),
    color: zColor.optional(),
    icono: z.string().max(8).optional().describe("Un emoji opcional"),
    descripcion: z.string().optional(),
  }),
  async ejecutar(args, { supabase, usuarioId }) {
    // La app sin conexión genera el id en el equipo
    const id = args.id ?? nuevoId();
    // Posición al final de sus hermanos
    let q = supabase
      .from("grupos")
      .select("posicion")
      .order("posicion", { ascending: false })
      .limit(1);
    q = args.padre_id ? q.eq("padre_id", args.padre_id) : q.is("padre_id", null);
    const ultimo = revisar(await q)[0];
    // Se inserta sin "returning": la política de SELECT consulta la fila y aún no la ve en la misma sentencia.
    revisar(
      await supabase.from("grupos").insert({
        id,
        dueno_id: usuarioId,
        nombre: args.nombre,
        tipo: args.tipo ?? "lista",
        padre_id: args.padre_id ?? null,
        color: args.color ?? "ninguno",
        icono: args.icono ?? null,
        descripcion: args.descripcion ?? null,
        posicion: (ultimo?.posicion ?? -1) + 1,
      }),
    );
    return revisar(await supabase.from("grupos").select("*").eq("id", id).single());
  },
});

export const editarGrupo = definirAccion({
  nombre: "editar_grupo",
  descripcion:
    "Edita una lista o un grupo por id: nombre, color, ícono, fondo, descripción, posición o padre_id " +
    "(para meter una lista en un grupo; null la saca del grupo).",
  entrada: z.object({
    id: zId("el grupo"),
    nombre: z.string().min(1).optional(),
    tipo: z.enum(TIPOS_GRUPO_ELEGIBLES).optional().describe(DESCRIPCION_TIPOS_GRUPO),
    color: zColor.optional(),
    icono: z.string().max(8).nullable().optional(),
    descripcion: z.string().nullable().optional(),
    fondo: zFondo.optional(),
    padre_id: zId("el grupo al que pasa la lista").nullable().optional(),
    posicion: z.number().int().optional(),
  }),
  async ejecutar({ id, ...cambios }, { supabase }) {
    if (Object.keys(cambios).length === 0) throw new ErrorAccion("No hay cambios que aplicar.");
    revisar(await supabase.from("grupos").update(cambios).eq("id", id));
    const g = revisarQuiza(await supabase.from("grupos").select("*").eq("id", id).maybeSingle());
    if (!g) throw new ErrorAccion("No encontré ese grupo o no tienes acceso.");
    return g;
  },
});

export const archivarGrupo = definirAccion({
  nombre: "archivar_grupo",
  descripcion: "Archiva (o desarchiva con archivado=false) un grupo por id. No borra nada.",
  entrada: z.object({
    id: zId("el grupo"),
    archivado: z
      .boolean()
      .optional()
      .describe("true para archivar (por defecto), false para restaurar"),
  }),
  async ejecutar({ id, archivado }, { supabase }) {
    const r = revisar(
      await supabase
        .from("grupos")
        .update({ archivado: archivado ?? true })
        .eq("id", id)
        .select("id"),
    );
    if (r.length === 0) throw new ErrorAccion("No encontré ese grupo o no puedes archivarlo.");
    return { id, archivado: archivado ?? true };
  },
});

export const borrarGrupo = definirAccion({
  nombre: "borrar_grupo",
  descripcion:
    "Borra una lista o un grupo por id. Si es un grupo (tipo espacio), sus listas no se borran: " +
    "quedan sueltas (como Desagrupar en To Do). Si es una lista, se borran sus secciones y sus tareas quedan sin lista. " +
    "Solo el dueño puede. IMPORTANTE: confirma con el usuario antes de llamarla.",
  requiereConfirmacion: true,
  entrada: z.object({ id: zId("la lista o el grupo") }),
  async ejecutar({ id }, { supabase }) {
    const g = revisarQuiza(
      await supabase.from("grupos").select("tipo, dueno_id").eq("id", id).maybeSingle(),
    );
    if (g?.tipo === "espacio") {
      // Desagrupar: las listas pasan a la raíz, al final
      const raiz = revisar(
        await supabase
          .from("grupos")
          .select("posicion")
          .is("padre_id", null)
          .order("posicion", { ascending: false })
          .limit(1),
      );
      let pos = (raiz[0]?.posicion ?? -1) + 1;
      const listas = revisar(
        await supabase.from("grupos").select("id").eq("padre_id", id).order("posicion"),
      );
      for (const l of listas)
        revisar(await supabase.from("grupos").update({ padre_id: null, posicion: pos++ }).eq("id", l.id));
    }
    const borrados = revisar(await supabase.from("grupos").delete().eq("id", id).select("id"));
    if (borrados.length === 0) throw new ErrorAccion("No pude borrar ese grupo (¿eres el dueño?).");
    return { borrado: id };
  },
});
