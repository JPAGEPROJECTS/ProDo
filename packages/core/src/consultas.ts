// Consultas que solo usa la interfaz (no son herramientas para la IA).
import { revisar, revisarQuiza, type ClienteSupabase } from "./definicion";
import type { Database } from "./tipos-db";
import { esquemaApariencia, type AparienciaPerfil } from "./apariencia";

export * from "./apariencia";

export type Tabla<T extends keyof Database["prodo"]["Tables"]> =
  Database["prodo"]["Tables"][T]["Row"];
export type Grupo = Tabla<"grupos">;
export type Tarea = Tabla<"tareas">;
export type Bloque = Tabla<"bloques">;
export type Etiqueta = Tabla<"etiquetas">;
export type Perfil = Tabla<"perfiles">;
export type Notificacion = Tabla<"notificaciones">;
export type Plantilla = Tabla<"plantillas">;
export type Recordatorio = Tabla<"recordatorios">;
export type TareaConEtiquetas = Tarea & { tarea_etiquetas: { etiqueta_id: string }[] };

/**
 * Crea el perfil del usuario la primera vez que entra a ProDo.
 * En la base compartida no hay trigger en auth.users (no se tocan las otras apps):
 * solo quien usa ProDo tiene perfil y aparece al compartir.
 */
export async function asegurarPerfil(
  supabase: ClienteSupabase,
  usuario: { id: string; email?: string | null; user_metadata?: Record<string, unknown> },
) {
  if (!usuario.email) return;
  const meta = usuario.user_metadata ?? {};
  const nombre =
    (meta.full_name as string | undefined) ??
    (meta.name as string | undefined) ??
    usuario.email.split("@")[0];
  revisar(
    await supabase
      .from("perfiles")
      .upsert(
        { id: usuario.id, correo: usuario.email.toLowerCase(), nombre },
        { onConflict: "id", ignoreDuplicates: true },
      ),
  );
  // El nombre de usuario elegido al crear la cuenta, si es válido y el perfil aún no tiene uno.
  // Si ya lo usa otra persona, el índice único lo rechaza y queda sin asignar.
  const elegido = meta.usuario;
  if (typeof elegido === "string" && /^[a-z0-9_.]{3,30}$/.test(elegido)) {
    await supabase.from("perfiles").update({ usuario: elegido }).eq("id", usuario.id).is("usuario", null);
  }
}

export async function miPerfil(supabase: ClienteSupabase, usuarioId: string) {
  return revisarQuiza(
    await supabase.from("perfiles").select("*").eq("id", usuarioId).maybeSingle(),
  );
}

export async function actualizarPerfil(
  supabase: ClienteSupabase,
  usuarioId: string,
  cambios: Partial<
    Pick<
      Perfil,
      | "nombre"
      | "usuario"
      | "zona_horaria"
      | "notif_compartidos"
      | "notif_recordatorios"
      | "notif_asignaciones"
      | "fondo"
      | "avatar"
      | "recordatorio_antes"
      | "recordatorio_pantalla_completa"
      | "posponer_min"
    >
  > & { apariencia?: AparienciaPerfil | null },
) {
  const { apariencia, ...resto } = cambios;
  const valores = {
    ...resto,
    ...(apariencia !== undefined && {
      apariencia: apariencia && esquemaApariencia.parse(apariencia),
    }),
  };
  const guardar = (v: typeof valores) =>
    supabase.from("perfiles").update(v).eq("id", usuarioId).select("*").single();
  const r = await guardar(valores);
  // Base sin la columna apariencia todavía (migración 20261231 sin aplicar): se guarda lo demás
  if (apariencia !== undefined && ["PGRST204", "42703"].includes(r.error?.code ?? "")) {
    if (Object.keys(resto).length) return revisar(await guardar(resto));
    return revisar(await supabase.from("perfiles").select("*").eq("id", usuarioId).single());
  }
  return revisar(r);
}

export async function buscarPerfiles(supabase: ClienteSupabase, texto: string) {
  const t = texto
    .trim()
    .toLowerCase()
    .replace(/[,()%]/g, "");
  const u = t.replace(/^@/, "");
  if (u.length < 2 || (t.length < 3 && !t.startsWith("@"))) return [];
  const r = await supabase
    .from("perfiles")
    .select("id, correo, nombre, usuario")
    .or(`correo.ilike.%${u}%,nombre.ilike.%${u}%,usuario.ilike.%${u}%`)
    .limit(8);
  // Base sin la columna usuario todavía (migración 20261219 sin aplicar)
  if (r.error?.code === "42703") {
    const viejos = revisar(
      await supabase
        .from("perfiles")
        .select("id, correo, nombre")
        .or(`correo.ilike.%${u}%,nombre.ilike.%${u}%`)
        .limit(8),
    );
    return viejos.map((p) => ({ ...p, usuario: null as string | null }));
  }
  return revisar(r);
}

export async function perfilesPorId(supabase: ClienteSupabase, ids: string[]) {
  if (ids.length === 0) return [];
  const r = await supabase.from("perfiles").select("id, correo, nombre, avatar").in("id", ids);
  if (r.error?.code === "42703")
    return revisar(await supabase.from("perfiles").select("id, correo, nombre").in("id", ids)).map(
      (p) => ({ ...p, avatar: null as string | null }),
    );
  return revisar(r);
}

/** ¿Está libre ese nombre de usuario? (no cuenta el propio) */
export async function usuarioDisponible(
  supabase: ClienteSupabase,
  usuario: string,
  usuarioId: string,
) {
  const r = revisarQuiza(
    await supabase.from("perfiles").select("id").eq("usuario", usuario).maybeSingle(),
  );
  return !r || r.id === usuarioId;
}

export type Recomendacion = Tabla<"recomendaciones"> & {
  perfiles: { nombre: string | null; usuario: string | null } | null;
};

/** Recomendaciones para la app, de todos los usuarios, las más nuevas primero. */
export async function listarRecomendaciones(supabase: ClienteSupabase) {
  return revisar(
    await supabase
      .from("recomendaciones")
      .select("*, perfiles(nombre, usuario)")
      .order("creado_en", { ascending: false })
      .limit(200),
  ) as unknown as Recomendacion[];
}

export async function crearRecomendacion(supabase: ClienteSupabase, texto: string) {
  const t = texto.trim();
  if (!t) throw new Error("Escribe tu recomendación.");
  revisar(await supabase.from("recomendaciones").insert({ texto: t.slice(0, 1000) }));
}

export async function borrarRecomendacion(supabase: ClienteSupabase, id: string) {
  revisar(await supabase.from("recomendaciones").delete().eq("id", id));
}

export async function misAsignadas(supabase: ClienteSupabase) {
  return revisar(
    await supabase.from("mis_asignadas").select("*").order("fecha_limite", { nullsFirst: false }),
  );
}

/** Tareas pendientes con fecha límite entre dos instantes (para "Hoy" y "Próximas"). */
export async function tareasEntre(supabase: ClienteSupabase, desde: Date | null, hasta: Date) {
  let q = supabase
    .from("tareas")
    .select("*, tarea_etiquetas(etiqueta_id)")
    .eq("completada", false)
    .lt("fecha_limite", hasta.toISOString())
    .order("fecha_limite");
  if (desde) q = q.gte("fecha_limite", desde.toISOString());
  return revisar(await q);
}

export async function listarNotificaciones(supabase: ClienteSupabase, limite = 30) {
  return revisar(
    await supabase
      .from("notificaciones")
      .select("*")
      .order("creado_en", { ascending: false })
      .limit(limite),
  );
}

export async function marcarLeidas(supabase: ClienteSupabase, ids?: string[]) {
  let q = supabase.from("notificaciones").update({ leida: true }).eq("leida", false);
  if (ids?.length) q = q.in("id", ids);
  return revisar(await q);
}

export async function guardarSuscripcionPush(
  supabase: ClienteSupabase,
  usuarioId: string,
  sub: { endpoint: string; p256dh: string; auth: string },
) {
  return revisar(
    await supabase
      .from("suscripciones_push")
      .upsert({ usuario_id: usuarioId, plataforma: "web", ...sub }, { onConflict: "endpoint" }),
  );
}

/** Guarda el token de Firebase del APK para recibir avisos con la app cerrada. */
export async function guardarTokenAndroid(supabase: ClienteSupabase, usuarioId: string, token: string) {
  return revisar(
    await supabase
      .from("suscripciones_push")
      .upsert({ usuario_id: usuarioId, plataforma: "android", endpoint: token }, { onConflict: "endpoint" }),
  );
}

/** Rol del usuario en un grupo: dueno, editor, lector o null. */
export async function rolEnGrupo(supabase: ClienteSupabase, grupoId: string) {
  return revisar(await supabase.rpc("rol_en_grupo", { p_grupo: grupoId })) as
    "dueno" | "editor" | "lector" | null;
}

/** Arma el árbol de grupos a partir de la lista plana. */
export interface NodoGrupo extends Grupo {
  hijos: NodoGrupo[];
}
export function armarArbol(grupos: Grupo[]): NodoGrupo[] {
  const nodos = new Map<string, NodoGrupo>(grupos.map((g) => [g.id, { ...g, hijos: [] }]));
  const raices: NodoGrupo[] = [];
  for (const n of nodos.values()) {
    const padre = n.padre_id ? nodos.get(n.padre_id) : undefined;
    // Si el padre no es visible (ej. me compartieron solo una lista), queda como raíz
    if (padre) padre.hijos.push(n);
    else raices.push(n);
  }
  const ordenar = (l: NodoGrupo[]) => {
    l.sort((a, b) => a.posicion - b.posicion || a.creado_en.localeCompare(b.creado_en));
    l.forEach((n) => ordenar(n.hijos));
  };
  ordenar(raices);
  return raices;
}

/** Tareas pendientes que el usuario puso en su "Mi día" para esa fecha (AAAA-MM-DD). */
export async function tareasDeMiDia(supabase: ClienteSupabase, fecha: string) {
  const filas = revisar(
    await supabase
      .from("mi_dia")
      .select("tareas(*, tarea_etiquetas(etiqueta_id))")
      .eq("fecha", fecha),
  ) as unknown as { tareas: TareaConEtiquetas | null }[];
  // tareas llega null si la persona ya no tiene acceso (RLS)
  return filas.map((f) => f.tareas).filter((t): t is TareaConEtiquetas => Boolean(t && !t.completada));
}

/**
 * Tareas que otra persona compartió directamente con el usuario (pendientes y completadas).
 * El estado "completada" es uno solo para todos: si el dueño la termina, aquí llega terminada.
 */
export async function tareasCompartidasConmigo(supabase: ClienteSupabase, usuarioId: string) {
  const filas = revisar(
    await supabase
      .from("compartidos")
      .select("tareas(*, tarea_etiquetas(etiqueta_id))")
      .eq("usuario_id", usuarioId)
      .not("tarea_id", "is", null),
  ) as unknown as { tareas: TareaConEtiquetas | null }[];
  return filas
    .map((f) => f.tareas)
    .filter((t): t is TareaConEtiquetas => Boolean(t && t.dueno_id !== usuarioId));
}

/** Datos públicos de una persona, para mostrar su avatar. */
export interface PersonaPublica {
  id: string;
  nombre: string | null;
  correo: string;
  usuario: string | null;
  /** Cómo se ve la persona (perfiles.avatar); null = iniciales. */
  avatar?: string | null;
}

export interface FilaCompartido {
  tarea_id: string | null;
  grupo_id: string | null;
  usuario_id: string;
  rol: "lector" | "editor";
}

/**
 * Todo lo compartido que el usuario puede ver (lo que él comparte y lo que le comparten, por RLS)
 * y los perfiles de las personas, para pintar avatares sin una consulta por tarea.
 */
export async function mapaCompartidos(supabase: ClienteSupabase) {
  const [filas, conAvatar] = await Promise.all([
    supabase.from("compartidos").select("tarea_id, grupo_id, usuario_id, rol"),
    supabase.from("perfiles").select("id, nombre, correo, usuario, avatar").limit(1000),
  ]);
  // Base sin la columna avatar todavía (migración 20261222 sin aplicar)
  const personas =
    conAvatar.error?.code === "42703"
      ? await supabase.from("perfiles").select("id, nombre, correo, usuario").limit(1000)
      : conAvatar;
  return {
    filas: revisar(filas) as FilaCompartido[],
    personas: revisar(personas) as PersonaPublica[],
  };
}
export type MapaCompartidos = Awaited<ReturnType<typeof mapaCompartidos>>;

/**
 * Vista "Compartidas": las tareas de otras personas que puedo ver (me las compartieron directo o
 * por una lista) y las mías que compartí (directo o porque su lista está compartida).
 * Incluye las completadas.
 */
export async function tareasCompartidas(
  supabase: ClienteSupabase,
  usuarioId: string,
  mias: { tareas: string[]; grupos: string[] },
) {
  const sel = "*, tarea_etiquetas(etiqueta_id)";
  const deOtros = supabase
    .from("tareas")
    .select(sel)
    .neq("dueno_id", usuarioId)
    .order("completada")
    .order("actualizado_en", { ascending: false })
    .limit(300);
  const filtros = [
    mias.tareas.length ? `id.in.(${mias.tareas.join(",")})` : null,
    mias.grupos.length ? `grupo_id.in.(${mias.grupos.join(",")})` : null,
  ].filter(Boolean);
  const [a, b] = await Promise.all([
    deOtros,
    filtros.length
      ? supabase
          .from("tareas")
          .select(sel)
          .eq("dueno_id", usuarioId)
          .or(filtros.join(","))
          .order("completada")
          .order("actualizado_en", { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const lista = [...(revisar(a) as TareaConEtiquetas[]), ...(revisar(b) as TareaConEtiquetas[])];
  const vistos = new Set<string>();
  return lista
    .filter((t) => !vistos.has(t.id) && vistos.add(t.id))
    .sort(
      (x, y) =>
        Number(x.completada) - Number(y.completada) ||
        y.actualizado_en.localeCompare(x.actualizado_en),
    );
}

/** Ids de las tareas que el usuario puso en su "Mi día" para esa fecha. */
export async function idsDeMiDia(supabase: ClienteSupabase, fecha: string) {
  const filas = revisar(await supabase.from("mi_dia").select("tarea_id").eq("fecha", fecha));
  return filas.map((f) => f.tarea_id);
}

/** Recordatorio personal con el título de su tarea. */
export type RecordatorioConTarea = Recordatorio & {
  tareas: { titulo: string; completada: boolean; fecha_limite: string | null } | null;
};

/** Mis recordatorios personales que aún van a sonar (o los de una tarea). */
export async function misRecordatorios(supabase: ClienteSupabase, tareaId?: string) {
  let q = supabase
    .from("recordatorios")
    .select("*, tareas(titulo, completada, fecha_limite)")
    .order("cuando");
  q = tareaId ? q.eq("tarea_id", tareaId) : q.eq("enviado", false);
  return revisar(await q) as unknown as RecordatorioConTarea[];
}
