import { z } from "zod";
import {
  definirAccion,
  ErrorAccion,
  revisar,
  revisarQuiza,
  zBloqueNuevo,
  zColor,
  zFecha,
  zId,
  zRepetir,
  zRepetirCada,
  type ClienteSupabase,
} from "../definicion";
import { diaLocal, nuevoId, patronIlike, resolverUsuario } from "../utiles";

export const SELECT_TAREA = "*, tarea_etiquetas(etiqueta_id)";

export const buscarTareas = definirAccion({
  nombre: "buscar_tareas",
  descripcion:
    "Busca tareas que el usuario puede ver. Filtra por texto (en el título y en el contenido de sus bloques), " +
    "grupo, etiqueta, persona asignada y estado (pendientes, completadas, vencidas o todas). " +
    "Úsala para encontrar el id de una tarea por su nombre antes de editarla o borrarla. " +
    "Cada tarea trae en_hoy: true si el usuario la puso hoy en la vista Hoy (\"Mi día\").",
  soloLectura: true,
  entrada: z.object({
    texto: z.string().optional().describe("Texto a buscar"),
    grupo_id: zId("la lista (o el grupo de listas, con incluir_subgrupos)").optional(),
    incluir_subgrupos: z
      .boolean()
      .optional()
      .describe("Con grupo_id: incluir también las tareas de sus listas (si es un grupo) o de sus secciones"),
    sin_grupo: z.boolean().optional().describe("Solo tareas sueltas (sin lista)"),
    etiqueta: z.string().optional().describe("Nombre o id de una etiqueta del usuario"),
    asignado_a: z.string().optional().describe('"yo", un correo o un id de usuario'),
    estado: z
      .enum(["pendientes", "completadas", "vencidas", "todas"])
      .optional()
      .describe("Por defecto: pendientes"),
    vence_antes: zFecha
      .optional()
      .describe("Solo tareas con fecha límite antes de esta fecha (ISO 8601)"),
    vence_despues: zFecha
      .optional()
      .describe("Solo tareas con fecha límite después de esta fecha (ISO 8601)"),
    limite: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe("Máximo de resultados (por defecto 50)"),
  }),
  async ejecutar(a, { supabase, usuarioId }) {
    let q = supabase.from("tareas").select(SELECT_TAREA);

    if (a.texto) {
      const patron = patronIlike(a.texto);
      const enBloques = revisar(
        await supabase.from("bloques").select("tarea_id").ilike("contenido", patron).limit(200),
      );
      const ids = [...new Set(enBloques.map((b) => b.tarea_id))];
      q = ids.length
        ? q.or(`titulo.ilike.${patron},id.in.(${ids.join(",")})`)
        : q.ilike("titulo", patron);
    }
    if (a.grupo_id) {
      const ids = a.incluir_subgrupos ? await descendientes(supabase, a.grupo_id) : [a.grupo_id];
      q = q.in("grupo_id", ids);
    }
    if (a.sin_grupo) q = q.is("grupo_id", null);
    if (a.etiqueta) {
      const etiqueta = revisar(
        await supabase
          .from("etiquetas")
          .select("id")
          .or(
            /^[0-9a-f-]{36}$/i.test(a.etiqueta)
              ? `id.eq.${a.etiqueta}`
              : `nombre.ilike.${a.etiqueta.replace(/[,()]/g, " ")}`,
          ),
      );
      if (etiqueta.length === 0) return [];
      const rel = revisar(
        await supabase
          .from("tarea_etiquetas")
          .select("tarea_id")
          .in(
            "etiqueta_id",
            etiqueta.map((e) => e.id),
          ),
      );
      if (rel.length === 0) return [];
      q = q.in(
        "id",
        rel.map((r) => r.tarea_id),
      );
    }
    if (a.asignado_a) {
      const quien =
        a.asignado_a === "yo" ? usuarioId : await resolverUsuario(supabase, a.asignado_a);
      q = q.eq("asignado_a", quien);
    }
    const estado = a.estado ?? "pendientes";
    if (estado === "pendientes") q = q.eq("completada", false);
    if (estado === "completadas") q = q.eq("completada", true);
    if (estado === "vencidas")
      q = q.eq("completada", false).lt("fecha_limite", new Date().toISOString());
    if (a.vence_antes) q = q.lt("fecha_limite", new Date(a.vence_antes).toISOString());
    if (a.vence_despues) q = q.gte("fecha_limite", new Date(a.vence_despues).toISOString());

    q = q
      .order("completada")
      .order("posicion")
      .order("creado_en", { ascending: false })
      .limit(a.limite ?? 50);
    const [tareas, hoy] = await Promise.all([q, idsEnHoy(supabase, usuarioId)]);
    return revisar(tareas).map((t) => ({ ...t, en_hoy: hoy.has(t.id) }));
  },
});

/** Ids de "Mi día" para el día local de la persona. Si falla, la búsqueda sigue sin esa marca. */
async function idsEnHoy(supabase: ClienteSupabase, usuarioId: string): Promise<Set<string>> {
  try {
    const perfil = revisarQuiza(
      await supabase.from("perfiles").select("zona_horaria").eq("id", usuarioId).maybeSingle(),
    );
    const filas = revisar(
      await supabase
        .from("mi_dia")
        .select("tarea_id")
        .eq("usuario_id", usuarioId)
        .eq("fecha", diaLocal(perfil?.zona_horaria)),
    );
    return new Set(filas.map((f) => f.tarea_id));
  } catch {
    return new Set();
  }
}

async function descendientes(supabase: ClienteSupabase, raiz: string): Promise<string[]> {
  const grupos = revisar(await supabase.from("grupos").select("id, padre_id"));
  const ids = [raiz];
  for (let i = 0; i < ids.length; i++) {
    for (const g of grupos) if (g.padre_id === ids[i]) ids.push(g.id);
  }
  return ids;
}

export const verTarea = definirAccion({
  nombre: "ver_tarea",
  descripcion:
    "Muestra una tarea por id con todos sus bloques en orden (texto, checkbox, título, separador), sus etiquetas y tu rol (dueno, editor o lector).",
  soloLectura: true,
  entrada: z.object({ id: zId("la tarea") }),
  async ejecutar({ id }, { supabase }) {
    const tarea = revisarQuiza(
      await supabase.from("tareas").select(SELECT_TAREA).eq("id", id).maybeSingle(),
    );
    if (!tarea) throw new ErrorAccion("No encontré esa tarea o no tienes acceso.");
    const [bloques, rol, etiquetas] = await Promise.all([
      supabase.from("bloques").select("*").eq("tarea_id", id).order("posicion"),
      supabase.rpc("rol_en_tarea", { p_tarea: id }),
      supabase.from("etiquetas").select("*"),
    ]);
    const mias = new Set(tarea.tarea_etiquetas.map((te) => te.etiqueta_id));
    return {
      ...tarea,
      bloques: revisar(bloques),
      rol: revisar(rol) as "dueno" | "editor" | "lector" | null,
      etiquetas: revisar(etiquetas).filter((e) => mias.has(e.id)),
    };
  },
});

export const crearTarea = definirAccion({
  nombre: "crear_tarea",
  descripcion:
    "Crea una tarea, suelta o dentro de una lista (las tareas no van directo en un grupo de listas), con bloques iniciales opcionales " +
    "(por ejemplo un título, un texto y una lista de checkboxes). " +
    "Si tiene fecha límite y no das recordatorio, se recuerda 1 hora antes. " +
    "Para asignarla a alguien, esa persona debe tener acceso al grupo. " +
    "Con repetir (diaria, laborables, semanal, mensual, anual) se repite: al completarla se crea la siguiente.",
  entrada: z.object({
    id: z.guid().optional().describe("Opcional: id propio para la tarea (normalmente se omite)"),
    titulo: z.string().min(1).describe("Título de la tarea"),
    grupo_id: zId("la lista donde va (o una sección de la lista)").optional(),
    color: zColor.optional(),
    fecha_limite: zFecha.optional(),
    recordatorio: zFecha.optional().describe("Cuándo avisar (ISO 8601)"),
    asignado_a: z.string().optional().describe("Correo o id del usuario asignado"),
    repetir: zRepetir.optional(),
    repetir_cada: zRepetirCada.optional(),
    bloques: z.array(zBloqueNuevo).optional().describe("Contenido inicial, en orden"),
  }),
  async ejecutar(a, ctx) {
    const { supabase, usuarioId, origen } = ctx;
    // La app sin conexión genera el id en el equipo para poder seguir editando la tarea
    const id = a.id ?? nuevoId();
    const asignado = a.asignado_a ? await resolverUsuario(supabase, a.asignado_a) : null;
    // Al principio de la lista
    let q = supabase.from("tareas").select("posicion").order("posicion").limit(1);
    q = a.grupo_id
      ? q.eq("grupo_id", a.grupo_id)
      : q.is("grupo_id", null).eq("dueno_id", usuarioId);
    const primero = revisar(await q)[0];
    revisar(
      await supabase.from("tareas").insert({
        id,
        dueno_id: usuarioId,
        titulo: a.titulo,
        grupo_id: a.grupo_id ?? null,
        color: a.color ?? "ninguno",
        fecha_limite: a.fecha_limite ? new Date(a.fecha_limite).toISOString() : null,
        recordatorio: a.recordatorio ? new Date(a.recordatorio).toISOString() : null,
        asignado_a: asignado,
        posicion: (primero?.posicion ?? 1) - 1,
        creada_por_ia: origen === "ia",
        repetir: a.repetir ?? null,
        repetir_cada: a.repetir_cada ?? 1,
      }),
    );
    if (a.bloques?.length) {
      revisar(
        await supabase.from("bloques").insert(
          a.bloques.map((b, i) => ({
            ...(b.id ? { id: b.id } : {}),
            tarea_id: id,
            tipo: b.tipo,
            contenido: b.tipo === "separador" ? "" : (b.contenido ?? ""),
            marcado: b.marcado ?? false,
            color: b.color ?? "ninguno",
            nivel: b.nivel ?? 0,
            posicion: i,
          })),
        ),
      );
    }
    return verTarea.ejecutar({ id }, ctx);
  },
});

export const editarTarea = definirAccion({
  nombre: "editar_tarea",
  descripcion:
    "Edita los datos de una tarea por id: título, color, fecha límite, recordatorio, repetición, fijada (arriba de su lista) o completada. " +
    "Para quitar la fecha límite o el recordatorio, pásalos como null. Para el contenido usa las acciones de bloques.",
  entrada: z.object({
    id: zId("la tarea"),
    titulo: z.string().min(1).optional(),
    color: zColor.optional(),
    fecha_limite: zFecha.nullable().optional(),
    recordatorio: zFecha.nullable().optional(),
    completada: z.boolean().optional(),
    repetir: zRepetir.optional(),
    repetir_cada: zRepetirCada.optional(),
    fijada: z.boolean().optional().describe("true la fija arriba de su lista; la ven así todos los que la comparten"),
  }),
  async ejecutar({ id, ...c }, { supabase }) {
    const cambios: typeof c & { actualizado_en: string } = {
      ...c,
      actualizado_en: new Date().toISOString(),
    };
    if (c.fecha_limite) cambios.fecha_limite = new Date(c.fecha_limite).toISOString();
    if (c.recordatorio) cambios.recordatorio = new Date(c.recordatorio).toISOString();
    const r = revisar(await supabase.from("tareas").update(cambios).eq("id", id).select("id"));
    if (r.length === 0) throw new ErrorAccion("No encontré esa tarea o no puedes editarla.");
    return revisar(await supabase.from("tareas").select(SELECT_TAREA).eq("id", id).single());
  },
});

export const completarTarea = definirAccion({
  nombre: "completar_tarea",
  descripcion:
    "Marca una tarea como completada (o pendiente otra vez con completada=false). " +
    "Si la tarea se repite, al completarla se crea sola la siguiente con la próxima fecha. " +
    "Repetir la llamada no cambia nada: no duplica la repetición ni vuelve a avisar.",
  entrada: z.object({
    id: zId("la tarea"),
    completada: z.boolean().optional().describe("Por defecto true"),
  }),
  async ejecutar({ id, completada }, { supabase }) {
    const objetivo = completada ?? true;
    // Solo cambia si está en el otro estado: una llamada repetida no vuelve a escribir
    const r = revisar(
      await supabase
        .from("tareas")
        .update({ completada: objetivo, actualizado_en: new Date().toISOString() })
        .eq("id", id)
        .neq("completada", objetivo)
        .select("id, titulo, completada"),
    );
    if (r.length > 0) return r[0];
    const actual = revisarQuiza(
      await supabase.from("tareas").select("id, titulo, completada").eq("id", id).maybeSingle(),
    );
    if (actual?.completada !== objetivo)
      throw new ErrorAccion("No encontré esa tarea o no puedes editarla.");
    return actual;
  },
});

export const ponerEnHoy = definirAccion({
  nombre: "poner_en_hoy",
  descripcion:
    "Agrega una tarea a la vista Hoy del usuario (\"Mi día\") sin cambiar su fecha límite, o la quita con en_hoy=false. " +
    "Es personal: los demás no lo ven, aunque la tarea sea compartida. Vale solo para ese día: al día siguiente " +
    "la tarea sale sola de Hoy. Sirve para cualquier tarea que el usuario pueda ver, también las de sus grupos.",
  entrada: z.object({
    id: zId("la tarea"),
    en_hoy: z.boolean().optional().describe("Por defecto true; false la quita de Hoy"),
    fecha: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Usa el formato AAAA-MM-DD")
      .optional()
      .describe("Día en formato AAAA-MM-DD. Por defecto, hoy en la zona horaria del usuario"),
  }),
  async ejecutar({ id, en_hoy, fecha }, { supabase, usuarioId }) {
    if (en_hoy === false) {
      revisar(
        await supabase.from("mi_dia").delete().eq("usuario_id", usuarioId).eq("tarea_id", id),
      );
      return { id, en_hoy: false };
    }
    let dia = fecha;
    if (!dia) {
      const perfil = revisarQuiza(
        await supabase.from("perfiles").select("zona_horaria").eq("id", usuarioId).maybeSingle(),
      );
      dia = diaLocal(perfil?.zona_horaria);
    }
    const r = await supabase
      .from("mi_dia")
      .upsert({ usuario_id: usuarioId, tarea_id: id, fecha: dia }, { onConflict: "usuario_id,tarea_id" })
      .select("tarea_id, fecha");
    // Sin acceso a la tarea, RLS rechaza el insert; si no existe, falla la clave foránea
    if (r.error && (r.error.code === "42501" || r.error.code === "23503"))
      throw new ErrorAccion("No encontré esa tarea o no tienes acceso.");
    revisar(r);
    return { id, en_hoy: true, fecha: dia };
  },
});

export const borrarTarea = definirAccion({
  nombre: "borrar_tarea",
  descripcion:
    "Borra una tarea por id con todos sus bloques. No se puede deshacer. " +
    "IMPORTANTE: confirma con el usuario antes de llamarla.",
  requiereConfirmacion: true,
  entrada: z.object({ id: zId("la tarea") }),
  async ejecutar({ id }, { supabase }) {
    const r = revisar(await supabase.from("tareas").delete().eq("id", id).select("id"));
    if (r.length === 0) throw new ErrorAccion("No encontré esa tarea o no puedes borrarla.");
    return { borrada: id };
  },
});

export const moverTarea = definirAccion({
  nombre: "mover_tarea",
  descripcion:
    "Mueve una tarea a otra lista (grupo_id null la deja suelta; no puede ir directo en un grupo de listas) y/o cambia su posición dentro de la lista.",
  entrada: z.object({
    id: zId("la tarea"),
    grupo_id: zId("la lista destino").nullable().optional(),
    posicion: z.number().int().optional().describe("Posición nueva (0 = arriba)"),
  }),
  async ejecutar({ id, grupo_id, posicion }, { supabase }) {
    const cambios: { grupo_id?: string | null; posicion?: number } = {};
    if (grupo_id !== undefined) cambios.grupo_id = grupo_id;
    if (posicion !== undefined) cambios.posicion = posicion;
    if (Object.keys(cambios).length === 0) throw new ErrorAccion("Indica grupo_id o posicion.");
    const r = revisar(
      await supabase.from("tareas").update(cambios).eq("id", id).select("id, grupo_id, posicion"),
    );
    if (r.length === 0) throw new ErrorAccion("No encontré esa tarea o no puedes moverla.");
    return r[0];
  },
});

export const asignarTarea = definirAccion({
  nombre: "asignar_tarea",
  descripcion:
    "Asigna una tarea a una persona (por correo o id) que ya tenga acceso a ella; null la desasigna. La persona recibe una notificación.",
  entrada: z.object({
    tarea_id: zId("la tarea"),
    usuario: z
      .string()
      .nullable()
      .describe("Correo, @usuario o id del usuario; null para quitar la asignación"),
  }),
  async ejecutar({ tarea_id, usuario }, { supabase }) {
    const quien = usuario ? await resolverUsuario(supabase, usuario) : null;
    const r = revisar(
      await supabase
        .from("tareas")
        .update({ asignado_a: quien })
        .eq("id", tarea_id)
        .select("id, asignado_a"),
    );
    if (r.length === 0) throw new ErrorAccion("No encontré esa tarea o no puedes editarla.");
    return r[0];
  },
});
