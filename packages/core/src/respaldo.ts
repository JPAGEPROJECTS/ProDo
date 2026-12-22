// Exportar e importar los datos propios de un usuario (respaldo en un archivo JSON).
// No es una herramienta para la IA: lo usa la pantalla de Ajustes.
// Todo pasa por el JWT del usuario, así que RLS decide qué se puede leer y escribir.
import { z } from "zod";
import { COLORES, ErrorAccion, TIPOS_BLOQUE, revisar, type ClienteSupabase } from "./definicion";
import { actualizarPerfil } from "./consultas";
import { nuevoId } from "./utiles";

export const VERSION_RESPALDO = 1;

const color = z.enum(COLORES).catch("ninguno");
const fecha = z.string().nullable().optional();
const repetir = z.enum(["diaria", "laborables", "semanal", "mensual", "anual"]).nullable().optional();

const grupoR = z.object({
  id: z.string().uuid(),
  padre_id: z.string().uuid().nullable().optional(),
  tipo: z.enum(["espacio", "proyecto", "lista", "seccion"]).catch("lista"),
  nombre: z.string().min(1),
  descripcion: z.string().nullable().optional(),
  color,
  icono: z.string().nullable().optional(),
  archivado: z.boolean().optional(),
  posicion: z.number().int().optional(),
  fondo: z.string().max(500).nullable().optional(),
  creado_en: z.string().optional(),
});

const tareaR = z.object({
  id: z.string().uuid(),
  grupo_id: z.string().uuid().nullable().optional(),
  asignado_a: z.string().uuid().nullable().optional(),
  titulo: z.string(),
  color,
  completada: z.boolean().optional(),
  fecha_limite: fecha,
  recordatorio: fecha,
  recordatorio_enviado: z.boolean().optional(),
  posicion: z.number().int().optional(),
  creada_por_ia: z.boolean().optional(),
  fijada: z.boolean().optional(),
  repetir,
  repetir_cada: z.number().int().min(1).max(365).optional(),
  repeticion_creada: z.boolean().optional(),
  creado_en: z.string().optional(),
  actualizado_en: z.string().optional(),
});

const bloqueR = z.object({
  id: z.string().uuid(),
  tarea_id: z.string().uuid(),
  tipo: z.enum(TIPOS_BLOQUE),
  contenido: z.string().optional(),
  marcado: z.boolean().optional(),
  color,
  nivel: z.number().int().min(0).max(3).optional(),
  posicion: z.number().int(),
  creado_en: z.string().optional(),
});

const etiquetaR = z.object({ id: z.string().uuid(), nombre: z.string().min(1), color });
const tareaEtiquetaR = z.object({ tarea_id: z.string().uuid(), etiqueta_id: z.string().uuid() });
const miDiaR = z.object({ tarea_id: z.string().uuid(), fecha: z.string() });

const plantillaR = z.object({
  id: z.string().uuid(),
  nombre: z.string().min(1).max(80),
  titulo: z.string().optional(),
  color,
  bloques: z.array(z.unknown()).optional(),
  creado_en: z.string().optional(),
});

const recordatorioR = z.object({
  id: z.string().uuid(),
  tarea_id: z.string().uuid(),
  cuando: z.string(),
  repetir,
  repetir_cada: z.number().int().min(1).max(365).optional(),
  pantalla_completa: z.boolean().optional(),
  enviado: z.boolean().optional(),
  creado_en: z.string().optional(),
});

const perfilR = z.object({
  nombre: z.string().nullable().optional(),
  zona_horaria: z.string().optional(),
  notif_compartidos: z.boolean().optional(),
  notif_recordatorios: z.boolean().optional(),
  notif_asignaciones: z.boolean().optional(),
  recordatorio_antes: z.number().int().min(0).max(10080).nullable().optional(),
  recordatorio_pantalla_completa: z.boolean().optional(),
  posponer_min: z.number().int().min(1).max(240).optional(),
  fondo: z.string().max(500).nullable().optional(),
  avatar: z.string().max(500).nullable().optional(),
});

export const esquemaRespaldo = z.object({
  app: z.literal("ProDo"),
  version: z.number().int(),
  exportado_en: z.string(),
  usuario_id: z.string().uuid(),
  correo: z.string().optional(),
  datos: z.object({
    perfil: perfilR.nullable().optional(),
    grupos: z.array(grupoR).default([]),
    tareas: z.array(tareaR).default([]),
    bloques: z.array(bloqueR).default([]),
    etiquetas: z.array(etiquetaR).default([]),
    tarea_etiquetas: z.array(tareaEtiquetaR).default([]),
    mi_dia: z.array(miDiaR).default([]),
    plantillas: z.array(plantillaR).default([]),
    recordatorios: z.array(recordatorioR).default([]),
  }),
});

export type Respaldo = z.output<typeof esquemaRespaldo>;

export interface ResumenRespaldo {
  listas: number;
  tareas: number;
  etiquetas: number;
  plantillas: number;
  recordatorios: number;
}

export function resumirRespaldo(r: Respaldo): ResumenRespaldo {
  return {
    listas: r.datos.grupos.filter((g) => g.tipo !== "seccion").length,
    tareas: r.datos.tareas.length,
    etiquetas: r.datos.etiquetas.length,
    plantillas: r.datos.plantillas.length,
    recordatorios: r.datos.recordatorios.length,
  };
}

const PAGINA = 1000; // límite de filas por respuesta de PostgREST
const LOTE_IDS = 150; // ids por filtro "in" (para no pasarse del largo de la URL)
const LOTE_ESCRITURA = 300;

type Pagina<T> = PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>;

/** Lee todas las filas, página por página. */
async function leerTodo<T>(consulta: (desde: number, hasta: number) => Pagina<T>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const pagina = revisar(await consulta(desde, desde + PAGINA - 1)) as T[];
    filas.push(...pagina);
    if (pagina.length < PAGINA) return filas;
  }
}

function trozos<T>(lista: T[], tamano: number): T[][] {
  const salida: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) salida.push(lista.slice(i, i + tamano));
  return salida;
}

/**
 * Junta los datos propios del usuario: sus listas y grupos, sus tareas (y las que otros crearon
 * dentro de sus listas), bloques, etiquetas, Mi día, plantillas, recordatorios y preferencias.
 * No incluye lo que otros le compartieron.
 */
export async function exportarDatos(supabase: ClienteSupabase, usuarioId: string): Promise<Respaldo> {
  const [perfil, grupos, etiquetas, plantillas, miDia, recordatorios] = await Promise.all([
    supabase.from("perfiles").select("*").eq("id", usuarioId).maybeSingle().then(revisar),
    leerTodo((a, b) =>
      supabase.from("grupos").select("*").eq("dueno_id", usuarioId).order("creado_en").order("id").range(a, b),
    ),
    leerTodo((a, b) =>
      supabase.from("etiquetas").select("*").eq("dueno_id", usuarioId).order("id").range(a, b),
    ),
    leerTodo((a, b) =>
      supabase.from("plantillas").select("*").eq("dueno_id", usuarioId).order("id").range(a, b),
    ),
    leerTodo((a, b) =>
      supabase.from("mi_dia").select("*").eq("usuario_id", usuarioId).order("tarea_id").range(a, b),
    ),
    leerTodo((a, b) =>
      supabase.from("recordatorios").select("*").eq("usuario_id", usuarioId).order("id").range(a, b),
    ),
  ]);

  // Tareas: las propias, más las que están dentro de mis listas
  const tareas = new Map<string, Record<string, unknown> & { id: string }>();
  for (const t of await leerTodo((a, b) =>
    supabase.from("tareas").select("*").eq("dueno_id", usuarioId).order("id").range(a, b),
  )) {
    tareas.set(t.id, t);
  }
  const misListas = grupos.filter((g) => g.tipo !== "espacio").map((g) => g.id);
  for (const ids of trozos(misListas, LOTE_IDS)) {
    for (const t of await leerTodo((a, b) =>
      supabase.from("tareas").select("*").in("grupo_id", ids).order("id").range(a, b),
    )) {
      tareas.set(t.id, t);
    }
  }
  const idsTareas = [...tareas.keys()];
  const enExport = new Set(idsTareas);

  const bloques: unknown[] = [];
  for (const ids of trozos(idsTareas, LOTE_IDS)) {
    bloques.push(
      ...(await leerTodo((a, b) =>
        supabase.from("bloques").select("*").in("tarea_id", ids).order("id").range(a, b),
      )),
    );
  }

  const tareaEtiquetas: { tarea_id: string; etiqueta_id: string }[] = [];
  for (const ids of trozos(
    etiquetas.map((e) => e.id),
    LOTE_IDS,
  )) {
    const filas = await leerTodo((a, b) =>
      supabase
        .from("tarea_etiquetas")
        .select("*")
        .in("etiqueta_id", ids)
        .order("tarea_id")
        .order("etiqueta_id")
        .range(a, b),
    );
    tareaEtiquetas.push(...filas.filter((f) => enExport.has(f.tarea_id)));
  }

  return esquemaRespaldo.parse({
    app: "ProDo",
    version: VERSION_RESPALDO,
    exportado_en: new Date().toISOString(),
    usuario_id: usuarioId,
    correo: perfil?.correo,
    datos: {
      perfil,
      grupos,
      tareas: [...tareas.values()],
      bloques,
      etiquetas,
      tarea_etiquetas: tareaEtiquetas,
      mi_dia: miDia.filter((m) => enExport.has(m.tarea_id)),
      plantillas,
      recordatorios: recordatorios.filter((r) => enExport.has(r.tarea_id)),
    },
  });
}

/** Lee y valida el contenido de un archivo de respaldo. */
export function leerRespaldo(texto: string): Respaldo {
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    throw new ErrorAccion("El archivo no es un respaldo de ProDo válido (no es JSON).");
  }
  const r = esquemaRespaldo.safeParse(json);
  if (!r.success) throw new ErrorAccion("El archivo no es un respaldo de ProDo válido.");
  if (r.data.version > VERSION_RESPALDO) {
    throw new ErrorAccion("Este respaldo es de una versión más nueva de ProDo. Actualiza la app.");
  }
  return r.data;
}

const ORDEN_TIPO = { espacio: 0, lista: 1, proyecto: 1, seccion: 2 } as const;

/**
 * Importa un respaldo como datos propios del usuario actual.
 * - Si el respaldo es de la misma cuenta, se conservan los ids: lo que ya existe no se toca
 *   y solo se crea lo que falta (importar dos veces no duplica).
 * - Si es de otra cuenta, todo se crea con ids nuevos.
 * Las etiquetas se juntan por nombre con las que ya existen.
 */
export async function importarDatos(
  supabase: ClienteSupabase,
  usuarioId: string,
  respaldo: Respaldo,
): Promise<ResumenRespaldo> {
  const d = respaldo.datos;
  const mismaCuenta = respaldo.usuario_id === usuarioId;
  const ids = new Map<string, string>();
  const mapear = (id: string) => {
    let nuevo = ids.get(id);
    if (!nuevo) {
      nuevo = mismaCuenta ? id : nuevoId();
      ids.set(id, nuevo);
    }
    return nuevo;
  };

  async function insertar(
    tabla: "grupos" | "tareas" | "bloques" | "plantillas" | "recordatorios" | "mi_dia" | "tarea_etiquetas",
    filas: Record<string, unknown>[],
    conflicto: string,
  ) {
    for (const lote of trozos(filas, LOTE_ESCRITURA)) {
      // Sin returning (ver CLAUDE.md): con ignoreDuplicates lo que ya existe se deja igual
      revisar(
        await supabase
          .from(tabla)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .upsert(lote as any, { onConflict: conflicto, ignoreDuplicates: true }),
      );
    }
  }

  // Grupos a los que el respaldo apunta pero que no vienen en él (p. ej. una lista compartida):
  // solo se usan si el usuario todavía puede editarlos.
  const idsGrupos = new Set(d.grupos.map((g) => g.id));
  const externos = [
    ...new Set(
      [...d.grupos.map((g) => g.padre_id), ...d.tareas.map((t) => t.grupo_id)].filter(
        (id): id is string => !!id && !idsGrupos.has(id),
      ),
    ),
  ];
  const gruposExternos = new Map<string, string>(); // id -> tipo
  for (const lote of trozos(externos, LOTE_IDS)) {
    const filas = revisar(await supabase.from("grupos").select("id, tipo").in("id", lote));
    for (const g of filas) gruposExternos.set(g.id, g.tipo);
  }
  const tipoDe = new Map<string, string>(d.grupos.map((g) => [g.id, g.tipo === "proyecto" ? "lista" : g.tipo]));

  // 1) Grupos, de arriba hacia abajo (grupo → lista → sección)
  const grupos = [...d.grupos]
    .sort((a, b) => ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo])
    .map((g) => {
      let tipo = tipoDe.get(g.id)!;
      let padre: string | null = null;
      if (g.padre_id && idsGrupos.has(g.padre_id)) padre = mapear(g.padre_id);
      else if (g.padre_id && gruposExternos.has(g.padre_id)) padre = g.padre_id;
      const tipoPadre = g.padre_id ? (tipoDe.get(g.padre_id) ?? gruposExternos.get(g.padre_id)) : undefined;
      // Si el padre ya no está o no encaja, la lista o sección queda suelta en la raíz
      if (tipo === "espacio") padre = null;
      if (tipo === "lista" && (!padre || tipoPadre !== "espacio")) padre = null;
      if (tipo === "seccion" && (!padre || tipoPadre !== "lista")) {
        tipo = "lista";
        padre = null;
      }
      tipoDe.set(g.id, tipo);
      return {
        id: mapear(g.id),
        dueno_id: usuarioId,
        padre_id: padre,
        tipo,
        nombre: g.nombre,
        descripcion: g.descripcion ?? null,
        color: g.color,
        icono: g.icono ?? null,
        archivado: g.archivado ?? false,
        posicion: g.posicion ?? 0,
        fondo: mismaCuenta ? (g.fondo ?? null) : null,
        ...(g.creado_en ? { creado_en: g.creado_en } : {}),
      };
    });
  for (const tipo of ["espacio", "lista", "seccion"]) {
    await insertar("grupos", grupos.filter((g) => g.tipo === tipo), "id");
  }

  // 2) Tareas
  const grupoDeTarea = (id: string | null | undefined): string | null => {
    if (!id) return null;
    if (idsGrupos.has(id)) return tipoDe.get(id) === "espacio" ? null : mapear(id);
    return gruposExternos.has(id) && gruposExternos.get(id) !== "espacio" ? id : null;
  };
  await insertar(
    "tareas",
    d.tareas.map((t) => ({
      id: mapear(t.id),
      dueno_id: usuarioId,
      grupo_id: grupoDeTarea(t.grupo_id),
      asignado_a: t.asignado_a === usuarioId ? usuarioId : null,
      titulo: t.titulo,
      color: t.color,
      completada: t.completada ?? false,
      fecha_limite: t.fecha_limite ?? null,
      recordatorio: t.recordatorio ?? null,
      recordatorio_enviado: t.recordatorio_enviado ?? false,
      posicion: t.posicion ?? 0,
      creada_por_ia: t.creada_por_ia ?? false,
      fijada: t.fijada ?? false,
      repetir: t.repetir ?? null,
      repetir_cada: t.repetir_cada ?? 1,
      repeticion_creada: t.repeticion_creada ?? false,
      ...(t.creado_en ? { creado_en: t.creado_en } : {}),
    })),
    "id",
  );
  const idsTareas = new Set(d.tareas.map((t) => t.id));

  // 3) Bloques
  await insertar(
    "bloques",
    d.bloques
      .filter((b) => idsTareas.has(b.tarea_id))
      .map((b) => ({
        id: mapear(b.id),
        tarea_id: mapear(b.tarea_id),
        tipo: b.tipo,
        contenido: b.contenido ?? "",
        marcado: b.marcado ?? false,
        color: b.color,
        nivel: b.nivel ?? 0,
        posicion: b.posicion,
      })),
    "id",
  );

  // 4) Etiquetas: se juntan por nombre con las que ya existen
  if (d.etiquetas.length) {
    for (const lote of trozos(d.etiquetas, LOTE_ESCRITURA)) {
      revisar(
        await supabase.from("etiquetas").upsert(
          lote.map((e) => ({ id: nuevoId(), dueno_id: usuarioId, nombre: e.nombre, color: e.color })),
          { onConflict: "dueno_id,nombre", ignoreDuplicates: true },
        ),
      );
    }
    const mias = await leerTodo((a, b) =>
      supabase.from("etiquetas").select("id, nombre").eq("dueno_id", usuarioId).order("id").range(a, b),
    );
    const porNombre = new Map(mias.map((e) => [e.nombre, e.id]));
    const etiquetaNueva = new Map(d.etiquetas.map((e) => [e.id, porNombre.get(e.nombre)]));
    await insertar(
      "tarea_etiquetas",
      d.tarea_etiquetas
        .filter((te) => idsTareas.has(te.tarea_id) && etiquetaNueva.get(te.etiqueta_id))
        .map((te) => ({ tarea_id: mapear(te.tarea_id), etiqueta_id: etiquetaNueva.get(te.etiqueta_id)! })),
      "tarea_id,etiqueta_id",
    );
  }

  // 5) Mi día, recordatorios y plantillas
  await insertar(
    "mi_dia",
    d.mi_dia
      .filter((m) => idsTareas.has(m.tarea_id))
      .map((m) => ({ usuario_id: usuarioId, tarea_id: mapear(m.tarea_id), fecha: m.fecha })),
    "usuario_id,tarea_id",
  );
  await insertar(
    "recordatorios",
    d.recordatorios
      .filter((r) => idsTareas.has(r.tarea_id))
      .map((r) => ({
        id: mapear(r.id),
        usuario_id: usuarioId,
        tarea_id: mapear(r.tarea_id),
        cuando: r.cuando,
        repetir: r.repetir ?? null,
        repetir_cada: r.repetir_cada ?? 1,
        pantalla_completa: r.pantalla_completa ?? true,
        enviado: r.enviado ?? false,
      })),
    "id",
  );
  await insertar(
    "plantillas",
    d.plantillas.map((p) => ({
      id: mapear(p.id),
      dueno_id: usuarioId,
      nombre: p.nombre,
      titulo: p.titulo ?? "",
      color: p.color,
      bloques: (p.bloques ?? []) as never,
    })),
    "id",
  );

  // 6) Preferencias
  if (d.perfil) {
    const { fondo, ...resto } = d.perfil;
    const cambios = Object.fromEntries(
      Object.entries({ ...resto, ...(mismaCuenta ? { fondo } : {}) }).filter(([, v]) => v !== undefined),
    );
    if (Object.keys(cambios).length) await actualizarPerfil(supabase, usuarioId, cambios);
  }

  return resumirRespaldo(respaldo);
}
