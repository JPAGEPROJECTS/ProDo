"use client";
// Navegación de la app de una sola página, con el estado en la URL (?vista=, ?grupo=, ?etiqueta=, ?tarea=).
import { useSyncExternalStore } from "react";

export type Vista = "hoy" | "proximas" | "asignadas" | "bandeja" | "compartidas" | "todas" | "estadisticas";
export interface Ruta {
  vista: Vista | null;
  grupo: string | null;
  etiqueta: string | null;
  tarea: string | null;
  chat: boolean;
}

const oyentes = new Set<() => void>();
let cache = "";
let rutaCache: Ruta = leer("");

function leer(search: string): Ruta {
  const p = new URLSearchParams(search);
  const grupo = p.get("grupo");
  const etiqueta = p.get("etiqueta");
  return {
    vista: grupo || etiqueta ? null : ((p.get("vista") as Vista) ?? "hoy"),
    grupo,
    etiqueta,
    tarea: p.get("tarea"),
    chat: p.get("chat") === "1",
  };
}

function suscribir(f: () => void) {
  oyentes.add(f);
  window.addEventListener("popstate", f);
  return () => {
    oyentes.delete(f);
    window.removeEventListener("popstate", f);
  };
}

function instantanea(): Ruta {
  const s = window.location.search;
  if (s !== cache) {
    cache = s;
    rutaCache = leer(s);
  }
  return rutaCache;
}

export function useRuta(): Ruta {
  return useSyncExternalStore(suscribir, instantanea, () => rutaCache);
}

export function navegar(
  cambios: Partial<Record<keyof Ruta, string | boolean | null>>,
  reemplazar = false,
) {
  const p = new URLSearchParams(window.location.search);
  // Cambiar de lista cierra la tarea abierta
  if ("vista" in cambios || "grupo" in cambios || "etiqueta" in cambios) {
    p.delete("vista");
    p.delete("grupo");
    p.delete("etiqueta");
    if (!("tarea" in cambios)) p.delete("tarea");
  }
  for (const [k, v] of Object.entries(cambios)) {
    if (v === null || v === false || v === undefined) p.delete(k);
    else p.set(k, v === true ? "1" : String(v));
  }
  const url = window.location.pathname + (p.toString() ? "?" + p.toString() : "");
  if (reemplazar) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  oyentes.forEach((f) => f());
}

/** Convierte las URLs de las notificaciones (/tareas/<id>, /grupos/<id>) en navegación interna. */
export function abrirUrlNotificacion(url: string | null) {
  if (!url) return;
  const t = url.match(/\/tareas\/([0-9a-f-]{36})/i);
  const g = url.match(/\/grupos\/([0-9a-f-]{36})/i);
  if (t) navegar({ tarea: t[1] });
  else if (g) navegar({ grupo: g[1] });
}
