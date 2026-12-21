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

interface Pendiente {
  id: string;
  nombre: string;
  args: Record<string, unknown>;
  creado: number;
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

// ---------- Cola persistente ----------

let cola: Pendiente[] = cargar();
let sincronizando = false;
let ultimoError: string | null = null;
const oyentes = new Set<() => void>();

function cargar(): Pendiente[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as Pendiente[];
  } catch {
    return [];
  }
}

function guardar() {
  localStorage.setItem(CLAVE, JSON.stringify(cola));
  instantanea = { pendientes: cola.length, sincronizando, error: ultimoError };
  oyentes.forEach((f) => f());
}

let instantanea: { pendientes: number; sincronizando: boolean; error: string | null } = {
  pendientes: cola.length,
  sincronizando,
  error: ultimoError,
};

/** Estado para la interfaz: cambios en cola, si está enviando y el último error. */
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

const esDuplicado = (e: unknown) => /duplicate key|23505/i.test(e instanceof Error ? e.message : String(e));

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
  cola.push({ id: nuevoId(), nombre, args, creado: Date.now() });
  guardar();
  return aplicarLocal(qc, nombre, args, ctx.usuarioId);
}

// ---------- Sincronizar ----------

export async function sincronizar(ctx: Contexto, qc: QueryClient) {
  if (sincronizando || cola.length === 0 || !ctx.usuarioId || !onlineManager.isOnline()) return;
  sincronizando = true;
  ultimoError = null;
  guardar();
  let descartadas = 0;
  try {
    while (cola.length > 0) {
      const p = cola[0];
      try {
        await ejecutarOperacion(p.nombre, p.args, ctx);
      } catch (e) {
        if (esErrorDeRed(e)) break; // se reintenta más tarde, en el mismo orden
        if (!esDuplicado(e)) {
          // Ya no aplica (por ejemplo, alguien borró la tarea): se descarta para no bloquear la cola
          descartadas++;
          console.warn("Cambio sin conexión descartado", p.nombre, e);
        }
      }
      cola.shift();
      guardar();
    }
  } finally {
    sincronizando = false;
    if (descartadas)
      ultimoError = `${descartadas} cambio${descartadas > 1 ? "s" : ""} hecho${descartadas > 1 ? "s" : ""} sin conexión no se pudo${descartadas > 1 ? "ieron" : ""} aplicar.`;
    guardar();
    if (cola.length === 0) qc.invalidateQueries();
  }
}

export function descartarError() {
  ultimoError = null;
  guardar();
}

/** Al cerrar sesión: borra la cola y la caché guardada en el equipo (pueden ser datos de otra persona). */
export function limpiarDatosLocales(qc: QueryClient) {
  cola = [];
  ultimoError = null;
  guardar();
  qc.clear();
  localStorage.removeItem("prodo-cache");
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
