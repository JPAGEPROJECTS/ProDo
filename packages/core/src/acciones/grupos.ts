import { z } from "zod";
import {
  definirAccion,
  ErrorAccion,
  revisar,
  revisarQuiza,
  TIPOS_GRUPO,
  zColor,
  zFondo,
  zId,
} from "../definicion";
import { nuevoId } from "../utiles";

export const listarGrupos = definirAccion({
  nombre: "listar_grupos",
  descripcion:
    "Lista los grupos (espacios, proyectos, listas y secciones) que el usuario puede ver, propios y compartidos. " +
    "Cada grupo trae su padre_id para armar el árbol. Úsala para encontrar el id de un grupo por su nombre.",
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
    "Crea un grupo. Los grupos se anidan: espacio > proyecto > lista > sección. " +
    "Para crearlo dentro de otro, pasa padre_id (búscalo antes con listar_grupos).",
  entrada: z.object({
    id: z.guid().optional().describe("Opcional: id propio para el grupo (normalmente se omite)"),
    nombre: z.string().min(1).describe("Nombre del grupo"),
    tipo: z
      .enum(TIPOS_GRUPO)
      .optional()
      .describe("espacio, proyecto, lista o seccion (por defecto lista)"),
    padre_id: zId("el grupo padre").optional(),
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
    "Edita un grupo por id: nombre, tipo, color, ícono, fondo, descripción, posición o padre (para moverlo dentro de otro; null lo deja en la raíz).",
  entrada: z.object({
    id: zId("el grupo"),
    nombre: z.string().min(1).optional(),
    tipo: z.enum(TIPOS_GRUPO).optional(),
    color: zColor.optional(),
    icono: z.string().max(8).nullable().optional(),
    descripcion: z.string().nullable().optional(),
    fondo: zFondo.optional(),
    padre_id: zId("el nuevo grupo padre").nullable().optional(),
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
    revisar(
      await supabase
        .from("grupos")
        .update({ archivado: archivado ?? true })
        .eq("id", id),
    );
    return { id, archivado: archivado ?? true };
  },
});

export const borrarGrupo = definirAccion({
  nombre: "borrar_grupo",
  descripcion:
    "Borra un grupo por id junto con sus subgrupos (las tareas quedan sueltas). Solo el dueño puede. " +
    "IMPORTANTE: confirma con el usuario antes de llamarla.",
  requiereConfirmacion: true,
  entrada: z.object({ id: zId("el grupo") }),
  async ejecutar({ id }, { supabase }) {
    const borrados = revisar(await supabase.from("grupos").delete().eq("id", id).select("id"));
    if (borrados.length === 0) throw new ErrorAccion("No pude borrar ese grupo (¿eres el dueño?).");
    return { borrado: id };
  },
});
