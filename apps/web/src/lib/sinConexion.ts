"use client";
// Modo sin conexión.
//
// - Lectura: la caché de TanStack Query se guarda en el equipo (ver Proveedores), así que las
//   vistas que ya se abrieron se pueden ver sin internet.
// - Escritura: si no hay red (o ya hay cambios esperando, para respetar el orden), la acción se
//   guarda en una cola en localStorage y se aplica en la caché local al instante.
// - Al volver la conexión (evento "online", al abrir la app o cada 20 s si hay cola) se envían
//   en orden. Los ids se generan en el equipo, así que reintentar no duplica nada.
import {
  actualizarPerfil,
  ejecutarAccion,
  marcarLeidas,
  nuevoId,
  type Bloque,
  type Contexto,
  type TareaConEtiquetas,
} from "@prodo/core";
import { onlineManager, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

type TareaDetalle = TareaConEtiquetas & { bloques: Bloque[]; rol: string | null; etiquetas: unknown[] };

export interface Pendiente {
  id: string;
  nombre: string;
  args: Record<string, unknown>;
  creado: number;
  /** Intentos fallidos por errores temporales del servidor (5xx, sesión vencida…). */
  intentos?: number;
  /** Motivo por el que no se pudo aplicar (solo en la lista de cambios con error). */
  error?: string;
  /** Cuándo falló por última vez. */
  fallo?: number;
}

/** Acciones que se pueden hacer sin conexión (no dependen de buscar datos en el servidor). */
const ENCOLABLES = new Set([
  "crear_tarea",
  "editar_tarea",
  "completar_tarea",
  "poner_en_hoy",
  "borrar_tarea",
  "mover_tarea",
  "agregar_bloques",
  "editar_bloque",
  "marcar_checkbox",
  "reordenar_bloques",
  "borrar_bloque",
  "crear_grupo",
  "editar_grupo",
  "archivar_grupo",
  "borrar_grupo",
  "etiquetar_tarea",
  "quitar_etiqueta",
  // Estas buscan a la persona por correo en el servidor: sin red quedan en cola y se aplican al conectar
  "compartir",
  "dejar_de_compartir",
  "asignar_tarea",
  // Operaciones de la app que no son acciones del núcleo (ver ejecutarOperacion)
  "marcar_leidas",
  "actualizar_perfil",
]);

/** Ejecuta una acción del núcleo o una operación propia de la app. */
function ejecutarOperacion(nombre: string, args: Record<string, unknown>, ctx: Contexto) {
  if (nombre === "marcar_leidas") return marcarLeidas(ctx.supabase, args.ids as string[] | undefined);
  if (nombre === "actualizar_perfil")
    return actualizarPerfil(ctx.supabase, ctx.usuarioId, args.cambios as Parameters<typeof actualizarPerfil>[2]);
  return ejecutarAccion(nombre, args, ctx);
}

const esLectura = (n: string) => /^(listar|buscar|ver)_/.test(n);

const CLAVE = "prodo-pendientes";
const CLAVE_ERRORES = "prodo-pendientes-error";
const CLAVE_ULTIMA = "prodo-ultima-sync";
/** Después de tantos errores temporales seguidos, el cambio pasa a "con error" para no frenar la cola. */
const MAX_INTENTOS = 5;

// ---------- Cola persistente ----------

let cola: Pendiente[] = cargar(CLAVE);
let fallidos: Pendiente[] = cargar(CLAVE_ERRORES);
let sincronizando = false;
let ultimoError: string | null = null;
let ultimaSync: number | null = cargarNumero(CLAVE_ULTIMA);
const oyentes = new Set<() => void>();

function cargar(clave: string): Pendiente[] {
  if (typeof window === "undefined") return [];
  try {
    const l = JSON.parse(localStorage.getItem(clave) ?? "[]");
    return Array.isArray(l) ? (l as Pendiente[]) : [];
  } catch {
    return [];
  }
}

function cargarNumero(clave: string): number | null {
  if (typeof window === "undefined") return null;
  const n = Number(localStorage.getItem(clave));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export interface EstadoSync {
  /** Cambios esperando a enviarse. */
  pendientes: number;
  /** Cambios que el servidor rechazó (se muestran en Ajustes → Sin conexión). */
  fallidos: number;
  sincronizando: boolean;
  error: string | null;
  /** Última vez que la cola quedó vacía tras enviar (ms). */
  ultimaSync: number | null;
  cola: readonly Pendiente[];
  conError: readonly Pendiente[];
}

function foto(): EstadoSync {
  return {
    pendientes: cola.length,
    fallidos: fallidos.length,
    sincronizando,
    error: ultimoError,
    ultimaSync,
    cola,
    conError: fallidos,
  };
}

function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(cola));
    localStorage.setItem(CLAVE_ERRORES, JSON.stringify(fallidos));
    if (ultimaSync) localStorage.setItem(CLAVE_ULTIMA, String(ultimaSync));
    else localStorage.removeItem(CLAVE_ULTIMA);
  } catch {
    /* almacenamiento lleno o bloqueado: la cola sigue en memoria */
  }
  instantanea = foto();
  oyentes.forEach((f) => f());
}

let instantanea: EstadoSync = foto();

// Otra pestaña cambió la cola: se recarga para no pisarla
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== CLAVE && e.key !== CLAVE_ERRORES && e.key !== CLAVE_ULTIMA) return;
    cola = cargar(CLAVE);
    fallidos = cargar(CLAVE_ERRORES);
    ultimaSync = cargarNumero(CLAVE_ULTIMA);
    instantanea = foto();
    oyentes.forEach((f) => f());
  });
}

/** Estado para la interfaz: cambios en cola, con error, si está enviando y el último error. */
export function useEstadoSync() {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => instantanea,
    () => instantanea,
  );
}

/** true si hay conexión según el navegador (lo mismo que usa TanStack Query). */
export function useEnLinea() {
  return useSyncExternalStore(
    (f) => onlineManager.subscribe(f),
    () => onlineManager.isOnline(),
    () => true,
  );
}

export function esErrorDeRed(e: unknown) {
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|timeout|AuthRetryableFetchError/i.test(
    m,
  );
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

const esDuplicado = (e: unknown) => /duplicate key|23505/i.test(mensaje(e));

/** Errores que pueden arreglarse solos (servidor caído, sesión por renovar): se reintenta luego. */
const esTemporal = (e: unknown) =>
  /\b5\d\d\b|server error|service unavailable|bad gateway|gateway timeout|upstream|jwt expired|too many requests|\b429\b/i.test(
    mensaje(e),
  );

// ---------- Ejecutar con respaldo ----------

/**
 * Ejecuta una acción del núcleo. Las escrituras encolables se guardan para después si no hay red.
 * Devuelve el resultado real o, sin conexión, uno local equivalente.
 */
export async function ejecutarConRespaldo<T>(
  nombre: string,
  argsOriginales: unknown,
  ctx: Contexto,
  qc: QueryClient,
): Promise<T> {
  if (esLectura(nombre)) return ejecutarAccion(nombre, argsOriginales, ctx) as Promise<T>;

  const args = conIds(nombre, { ...(argsOriginales as Record<string, unknown>) });
  const encolable = ENCOLABLES.has(nombre);
  const hayRed = onlineManager.isOnline();

  if (!hayRed || cola.length > 0) {
    if (!encolable) throw new Error("Sin conexión: esta acción necesita internet.");
    return encolar(nombre, args, ctx, qc) as T;
  }
  try {
    return (await ejecutarOperacion(nombre, args, ctx)) as T;
  } catch (e) {
    if (encolable && esErrorDeRed(e)) return encolar(nombre, args, ctx, qc) as T;
    throw e;
  }
}

/** Fija los ids en el equipo para que la acción sea repetible y se pueda seguir editando. */
function conIds(nombre: string, a: Record<string, unknown>) {
  if (nombre === "crear_tarea") {
    a.id ??= nuevoId();
    if (Array.isArray(a.bloques))
      a.bloques = (a.bloques as Record<string, unknown>[]).map((b) => ({ ...b, id: b.id ?? nuevoId() }));
  }
  if (nombre === "crear_grupo") a.id ??= nuevoId();
  if (nombre === "agregar_bloques" && Array.isArray(a.bloques))
    a.bloques = (a.bloques as Record<string, unknown>[]).map((b) => ({ ...b, id: b.id ?? nuevoId() }));
  return a;
}

function encolar(nombre: string, args: Record<string, unknown>, ctx: Contexto, qc: QueryClient) {
  cola = [...cola, { id: nuevoId(), nombre, args, creado: Date.now() }];
  guardar();
  return aplicarLocal(qc, nombre, args, ctx.usuarioId);
}

// ---------- Sincronizar ----------

export async function sincronizar(ctx: Contexto, qc: QueryClient) {
  if (sincronizando || cola.length === 0 || !ctx.usuarioId || !onlineManager.isOnline()) return;
  sincronizando = true;
  ultimoError = null;
  guardar();
  let rechazadas = 0;
  try {
    while (cola.length > 0) {
      const p = cola[0];
      try {
        await ejecutarOperacion(p.nombre, p.args, ctx);
      } catch (e) {
        if (esErrorDeRed(e)) break; // se reintenta más tarde, en el mismo orden
        if (!esDuplicado(e)) {
          const intentos = (p.intentos ?? 0) + 1;
          if (esTemporal(e) && intentos < MAX_INTENTOS) {
            cola = [{ ...p, intentos }, ...cola.slice(1)];
            guardar();
            break; // el servidor no respondió bien: se reintenta luego sin perder el orden
          }
          // El servidor lo rechazó (por ejemplo, alguien borró la tarea o ya no hay permiso):
          // se aparta a "con error" para no bloquear la cola y la persona decide qué hacer
          rechazadas++;
          fallidos = [...fallidos, { ...p, intentos, error: mensaje(e) || "Error desconocido", fallo: Date.now() }];
          console.warn("Cambio sin conexión rechazado", p.nombre, e);
        }
      }
      cola = cola.slice(1);
      guardar();
    }
    if (cola.length === 0) ultimaSync = Date.now();
  } finally {
    sincronizando = false;
    if (rechazadas)
      ultimoError =
        rechazadas > 1
          ? `${rechazadas} cambios hechos sin conexión no se pudieron aplicar.`
          : "1 cambio hecho sin conexión no se pudo aplicar.";
    guardar();
    if (cola.length === 0) qc.invalidateQueries();
  }
}

export function descartarError() {
  ultimoError = null;
  guardar();
}

// ---------- Gestionar la cola desde Ajustes ----------

/** Quita un cambio en espera o con error. Recarga los datos para deshacer su efecto local. */
export function descartarPendiente(id: string, qc: QueryClient) {
  if (cola[0]?.id === id && sincronizando) return false; // se está enviando ahora mismo
  cola = cola.filter((p) => p.id !== id);
  fallidos = fallidos.filter((p) => p.id !== id);
  if (!fallidos.length) ultimoError = null;
  guardar();
  if (onlineManager.isOnline()) void qc.invalidateQueries();
  return true;
}

/** Vacía la cola y la lista de errores. Lo hecho sin conexión se pierde. */
export function descartarTodos(qc: QueryClient, cuales: "todo" | "errores" = "todo") {
  if (sincronizando && cuales === "todo") return false;
  if (cuales === "todo") cola = [];
  fallidos = [];
  ultimoError = null;
  guardar();
  if (onlineManager.isOnline()) void qc.invalidateQueries();
  return true;
}

/** Vuelve a poner en la cola un cambio que falló (al final, para no adelantarse a los demás). */
export function reintentarFallido(id: string, ctx: Contexto, qc: QueryClient) {
  const p = fallidos.find((x) => x.id === id);
  if (!p) return;
  fallidos = fallidos.filter((x) => x.id !== id);
  cola = [...cola, { id: p.id, nombre: p.nombre, args: p.args, creado: p.creado }];
  if (!fallidos.length) ultimoError = null;
  guardar();
  return sincronizar(ctx, qc);
}

/** Envía la cola ya mismo (botón "Sincronizar ahora"). */
export function reintentarAhora(ctx: Contexto, qc: QueryClient) {
  cola = cola.map((p) => ({ ...p, intentos: 0 }));
  guardar();
  return sincronizar(ctx, qc);
}

const NOMBRES: Record<string, string> = {
  crear_tarea: "Crear tarea",
  editar_tarea: "Editar tarea",
  completar_tarea: "Completar tarea",
  poner_en_hoy: "Cambiar Mi día",
  borrar_tarea: "Borrar tarea",
  mover_tarea: "Mover tarea",
  agregar_bloques: "Agregar contenido",
  editar_bloque: "Editar contenido",
  marcar_checkbox: "Marcar casilla",
  reordenar_bloques: "Reordenar contenido",
  borrar_bloque: "Borrar contenido",
  crear_grupo: "Crear lista",
  editar_grupo: "Editar lista",
  archivar_grupo: "Archivar lista",
  borrar_grupo: "Borrar lista",
  etiquetar_tarea: "Poner etiqueta",
  quitar_etiqueta: "Quitar etiqueta",
  compartir: "Compartir",
  dejar_de_compartir: "Dejar de compartir",
  asignar_tarea: "Asignar tarea",
  marcar_leidas: "Marcar notificaciones como leídas",
  actualizar_perfil: "Cambiar tu perfil",
};

/** Texto legible de un cambio en cola: qué es y sobre qué (con el nombre de la tarea si se conoce). */
export function describirPendiente(p: Pendiente, qc: QueryClient): { accion: string; sobre: string | null } {
  const a = p.args;
  let accion = NOMBRES[p.nombre] ?? p.nombre.replace(/_/g, " ");
  if (p.nombre === "completar_tarea" && a.completada === false) accion = "Reabrir tarea";
  if (p.nombre === "poner_en_hoy") accion = a.en_hoy === false ? "Quitar de Mi día" : "Poner en Mi día";
  if (p.nombre === "marcar_checkbox" && a.marcado === false) accion = "Desmarcar casilla";
  if (p.nombre === "archivar_grupo" && a.archivado === false) accion = "Desarchivar lista";
  if (p.nombre === "crear_grupo" && a.tipo === "espacio") accion = "Crear grupo";

  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  if (texto(a.titulo) && p.nombre === "crear_tarea") return { accion, sobre: texto(a.titulo) };
  if (texto(a.nombre) && p.nombre.endsWith("_grupo")) return { accion, sobre: texto(a.nombre) };

  const idTarea = texto(a.tarea_id) ?? (p.nombre.endsWith("_tarea") || p.nombre === "poner_en_hoy" ? texto(a.id) : null);
  if (idTarea) {
    const t = qc.getQueryData<{ titulo?: string }>(["tarea", idTarea]);
    let titulo = t?.titulo ?? null;
    if (!titulo)
      for (const [, l] of qc.getQueriesData<TareaConEtiquetas[]>({ queryKey: ["tareas"] })) {
        titulo ??= Array.isArray(l) ? (l.find((x) => x.id === idTarea)?.titulo ?? null) : null;
      }
    return { accion, sobre: titulo };
  }
  if (p.nombre.endsWith("_grupo") && texto(a.id)) {
    const g = qc.getQueryData<{ id: string; nombre: string }[]>(["grupos"])?.find((x) => x.id === a.id);
    return { accion, sobre: g?.nombre ?? null };
  }
  if (p.nombre === "compartir" || p.nombre === "dejar_de_compartir" || p.nombre === "asignar_tarea")
    return { accion, sobre: texto(a.usuario) ?? texto(a.correo) };
  return { accion, sobre: null };
}

/** Al cerrar sesión: borra la cola y la caché guardada en el equipo (pueden ser datos de otra persona). */
export function limpiarDatosLocales(qc: QueryClient) {
  cola = [];
  fallidos = [];
  ultimaSync = null;
  ultimoError = null;
  guardar();
  qc.clear();
  localStorage.removeItem("prodo-cache");
  localStorage.removeItem("prodo-ultima-precarga");
}

/** Sesión guardada por Supabase en el equipo (para seguir trabajando sin red con el token vencido). */
export function sesionGuardada<T>(): T | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (/^sb-.*-auth-token$/.test(k)) {
        const s = JSON.parse(localStorage.getItem(k) ?? "null");
        if (s?.user?.id && s.access_token) return s as T;
      }
    }
  } catch {
    /* nada guardado */
  }
  return null;
}

/** Envía la cola al abrir la app, al volver la red, al volver a primer plano y cada 20 s si hay cola. */
export function iniciarSincronizacion(ctx: () => Contexto, qc: QueryClient) {
  const intentar = () => void sincronizar(ctx(), qc);
  intentar();
  const quitarRed = onlineManager.subscribe((enLinea) => enLinea && intentar());
  const alVolver = () => document.visibilityState === "visible" && intentar();
  document.addEventListener("visibilitychange", alVolver);
  const reloj = setInterval(() => cola.length > 0 && intentar(), 20_000);
  return () => {
    quitarRed();
    document.removeEventListener("visibilitychange", alVolver);
    clearInterval(reloj);
  };
}

// ---------- Aplicar en la caché local ----------

function finDeHoy(dias = 0) {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  d.setDate(d.getDate() + dias);
  return d;
}

/** ¿La tarea nueva pertenece a la lista con esta clave? (misma lógica que useTareas) */
function entraEnLista(clave: string, t: TareaConEtiquetas, uid: string) {
  const f = t.fecha_limite ? new Date(t.fecha_limite) : null;
  if (clave.startsWith("g:")) return t.grupo_id === clave.slice(2);
  if (clave.startsWith("e:")) return false;
  switch (clave) {
    case "v:hoy":
      return Boolean(f && f <= finDeHoy());
    case "v:proximas":
      return Boolean(f && f > finDeHoy() && f <= finDeHoy(7));
    case "v:bandeja":
      return !t.grupo_id && t.dueno_id === uid;
    case "v:asignadas":
      return t.asignado_a === uid;
    case "v:compartidas":
      return false; // una tarea nueva todavía no está compartida
    default:
      return true; // "todas": pendientes
  }
}

function cambiarListas(qc: QueryClient, f: (l: TareaConEtiquetas[], clave: string) => TareaConEtiquetas[]) {
  for (const [key, l] of qc.getQueriesData<TareaConEtiquetas[]>({ queryKey: ["tareas"] })) {
    if (Array.isArray(l)) qc.setQueryData(key, f(l, String(key[1])));
  }
}

function cambiarDetalle(qc: QueryClient, id: string, f: (t: TareaDetalle) => TareaDetalle) {
  qc.setQueryData<TareaDetalle>(["tarea", id], (t) => (t ? f(t) : t));
}

/** Busca la tarea abierta en caché que contiene este bloque. */
function tareaDelBloque(qc: QueryClient, bloqueId: string) {
  for (const [key, t] of qc.getQueriesData<TareaDetalle>({ queryKey: ["tarea"] })) {
    if (t?.bloques?.some((b) => b.id === bloqueId)) return String(key[1]);
  }
  return null;
}

function aplicarLocal(qc: QueryClient, nombre: string, a: Record<string, unknown>, uid: string): unknown {
  const ahora = new Date().toISOString();
  switch (nombre) {
    case "crear_tarea": {
      const id = a.id as string;
      const tarea: TareaConEtiquetas = {
        id,
        titulo: a.titulo as string,
        dueno_id: uid,
        grupo_id: (a.grupo_id as string) ?? null,
        color: (a.color as TareaConEtiquetas["color"]) ?? "ninguno",
        fecha_limite: a.fecha_limite ? new Date(a.fecha_limite as string).toISOString() : null,
        recordatorio: a.recordatorio ? new Date(a.recordatorio as string).toISOString() : null,
        asignado_a: null,
        completada: false,
        completada_por: null,
        completada_en: null,
        creada_por_ia: false,
        recordatorio_enviado: false,
        repetir: (a.repetir as string | null) ?? null,
        repetir_cada: (a.repetir_cada as number) ?? 1,
        repeticion_creada: false,
        fijada: false,
        posicion: -1,
        creado_en: ahora,
        actualizado_en: ahora,
        tarea_etiquetas: [],
      };
      cambiarListas(qc, (l, clave) =>
        entraEnLista(clave, tarea, uid) && !l.some((t) => t.id === id) ? [tarea, ...l] : l,
      );
      const bloques = ((a.bloques as Record<string, unknown>[]) ?? []).map(
        (b, i) =>
          ({
            id: b.id as string,
            tarea_id: id,
            tipo: b.tipo,
            contenido: (b.contenido as string) ?? "",
            marcado: (b.marcado as boolean) ?? false,
            color: b.color ?? "ninguno",
            nivel: (b.nivel as number) ?? 0,
            posicion: i,
            creado_en: ahora,
          }) as Bloque,
      );
      const detalle: TareaDetalle = { ...tarea, bloques, rol: "dueno", etiquetas: [] };
      qc.setQueryData(["tarea", id], detalle);
      return detalle;
    }
    case "editar_tarea":
    case "completar_tarea": {
      const { id, ...c } = a as { id: string } & Record<string, unknown>;
      if (nombre === "completar_tarea") c.completada = c.completada ?? true;
      for (const k of ["fecha_limite", "recordatorio"])
        if (c[k]) c[k] = new Date(c[k] as string).toISOString();
      const cambios = { ...c, actualizado_en: ahora } as Partial<TareaConEtiquetas>;
      cambiarListas(qc, (l) => l.map((t) => (t.id === id ? { ...t, ...cambios } : t)));
      cambiarDetalle(qc, id, (t) => ({ ...t, ...cambios }));
      return { id, ...cambios };
    }
    case "poner_en_hoy": {
      const id = a.id as string;
      const enHoy = a.en_hoy !== false;
      const fecha = a.fecha as string;
      qc.setQueryData<string[]>(["mi_dia", fecha], (l = []) =>
        enHoy ? [...new Set([...l, id])] : l.filter((x) => x !== id),
      );
      // Busca la tarea en cualquier lista guardada para mostrarla en Hoy
      let tarea: TareaConEtiquetas | undefined;
      for (const [, l] of qc.getQueriesData<TareaConEtiquetas[]>({ queryKey: ["tareas"] }))
        tarea ??= Array.isArray(l) ? l.find((t) => t.id === id) : undefined;
      qc.setQueryData<TareaConEtiquetas[]>(["tareas", "v:hoy"], (l) => {
        if (!l) return l;
        if (enHoy) return tarea && !l.some((t) => t.id === id) ? [...l, tarea] : l;
        // Se queda si su fecha límite ya la pone en Hoy
        return l.filter((t) => t.id !== id || entraEnLista("v:hoy", t, uid));
      });
      return { id, en_hoy: enHoy, fecha };
    }
    case "borrar_tarea": {
      const id = a.id as string;
      cambiarListas(qc, (l) => l.filter((t) => t.id !== id));
      qc.removeQueries({ queryKey: ["tarea", id] });
      return { borrada: id };
    }
    case "mover_tarea": {
      const { id, ...c } = a as { id: string } & Partial<TareaConEtiquetas>;
      cambiarListas(qc, (l, clave) =>
        l
          .map((t) => (t.id === id ? { ...t, ...c } : t))
          .filter((t) => !(t.id === id && clave.startsWith("g:") && c.grupo_id !== undefined && t.grupo_id !== clave.slice(2))),
      );
      cambiarDetalle(qc, id, (t) => ({ ...t, ...c }));
      return { id, ...c };
    }
    case "agregar_bloques": {
      const tareaId = a.tarea_id as string;
      cambiarDetalle(qc, tareaId, (t) => {
        const nuevos = (a.bloques as Record<string, unknown>[])
          .filter((b) => !t.bloques.some((x) => x.id === b.id))
          .map(
            (b) =>
              ({
                id: b.id as string,
                tarea_id: tareaId,
                tipo: b.tipo,
                contenido: (b.contenido as string) ?? "",
                marcado: (b.marcado as boolean) ?? false,
                color: b.color ?? "ninguno",
                nivel: (b.nivel as number) ?? 0,
                posicion: 0,
                creado_en: ahora,
              }) as Bloque,
          );
        if (!nuevos.length) return t;
        const lista = [...t.bloques];
        const i = a.despues_de ? lista.findIndex((b) => b.id === a.despues_de) + 1 : lista.length;
        lista.splice(i > 0 ? i : lista.length, 0, ...nuevos);
        return { ...t, bloques: lista.map((b, pos) => ({ ...b, posicion: pos })) };
      });
      return { agregados: (a.bloques as unknown[]).length };
    }
    case "editar_bloque":
    case "marcar_checkbox": {
      const { id, ...c } = a as { id: string } & Partial<Bloque>;
      if (nombre === "marcar_checkbox") c.marcado = c.marcado ?? true;
      const tareaId = tareaDelBloque(qc, id);
      if (tareaId)
        cambiarDetalle(qc, tareaId, (t) => ({
          ...t,
          bloques: t.bloques.map((b) => (b.id === id ? { ...b, ...c } : b)),
        }));
      return { id, ...c };
    }
    case "borrar_bloque": {
      const id = a.id as string;
      const tareaId = tareaDelBloque(qc, id);
      if (tareaId)
        cambiarDetalle(qc, tareaId, (t) => ({ ...t, bloques: t.bloques.filter((b) => b.id !== id) }));
      return { borrado: id };
    }
    case "reordenar_bloques": {
      const ids = a.ids as string[];
      cambiarDetalle(qc, a.tarea_id as string, (t) => ({
        ...t,
        bloques: ids
          .map((id) => t.bloques.find((b) => b.id === id))
          .filter((b): b is Bloque => Boolean(b))
          .map((b, pos) => ({ ...b, posicion: pos })),
      }));
      return { tarea_id: a.tarea_id, orden: ids };
    }
    case "crear_grupo": {
      const grupo = {
        id: a.id,
        dueno_id: uid,
        nombre: a.nombre,
        tipo: a.tipo ?? "lista",
        padre_id: a.padre_id ?? null,
        color: a.color ?? "ninguno",
        icono: a.icono ?? null,
        descripcion: a.descripcion ?? null,
        archivado: false,
        posicion: 9999,
        creado_en: ahora,
      };
      qc.setQueryData<Record<string, unknown>[]>(["grupos"], (l) =>
        l && !l.some((g) => g.id === a.id) ? [...l, grupo] : l,
      );
      qc.setQueryData(["tareas", `g:${a.id}`], []);
      return grupo;
    }
    case "archivar_grupo":
    case "borrar_grupo": {
      if (nombre === "archivar_grupo" && a.archivado === false) return { id: a.id };
      // Quita el grupo y sus subgrupos de la barra lateral. Borrar un grupo de listas no borra
      // sus listas: quedan sueltas (como hace borrar_grupo en el servidor).
      qc.setQueryData<{ id: string; padre_id: string | null; tipo?: string }[]>(["grupos"], (l) => {
        if (!l) return l;
        if (nombre === "borrar_grupo" && l.find((g) => g.id === a.id)?.tipo === "espacio")
          return l
            .filter((g) => g.id !== a.id)
            .map((g) => (g.padre_id === a.id ? { ...g, padre_id: null, posicion: 9999 } : g));
        const fuera = new Set([a.id as string]);
        let creció = true;
        while (creció) {
          creció = false;
          for (const g of l)
            if (g.padre_id && fuera.has(g.padre_id) && !fuera.has(g.id)) {
              fuera.add(g.id);
              creció = true;
            }
        }
        return l.filter((g) => !fuera.has(g.id));
      });
      return { id: a.id };
    }
    case "asignar_tarea": {
      // Solo se puede reflejar al quitar la asignación; asignar necesita buscar a la persona
      if (a.usuario === null) {
        const id = a.tarea_id as string;
        cambiarListas(qc, (l) => l.map((t) => (t.id === id ? { ...t, asignado_a: null } : t)));
        cambiarDetalle(qc, id, (t) => ({ ...t, asignado_a: null }));
      }
      return {};
    }
    case "marcar_leidas": {
      const ids = a.ids as string[] | undefined;
      qc.setQueryData<{ id: string; leida: boolean }[]>(["notificaciones"], (l) =>
        l?.map((n) => (!ids || ids.includes(n.id) ? { ...n, leida: true } : n)),
      );
      return {};
    }
    case "actualizar_perfil": {
      qc.setQueryData<Record<string, unknown> | null>(["perfil"], (p) =>
        p ? { ...p, ...(a.cambios as object) } : p,
      );
      return {};
    }
    case "editar_grupo": {
      const { id, ...c } = a as { id: string } & Record<string, unknown>;
      qc.setQueryData<Record<string, unknown>[]>(["grupos"], (l) =>
        l?.map((g) => (g.id === id ? { ...g, ...c } : g)),
      );
      return { id, ...c };
    }
    default:
      return {};
  }
}
