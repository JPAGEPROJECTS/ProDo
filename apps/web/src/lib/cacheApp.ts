"use client";
// Caché de la app en el equipo (service worker + localStorage): descargar todo y medir cuánto ocupa.
import { esNativo } from "./plataforma";

/** Pide algo al service worker activo y espera la respuesta (o se rinde a los `ms`). */
function pedirAlSw<T>(mensaje: unknown, ms = 60_000): Promise<T | null> {
  return new Promise((resolver) => {
    const sw = navigator.serviceWorker?.controller;
    if (!sw) return resolver(null);
    const canal = new MessageChannel();
    const t = setTimeout(() => resolver(null), ms);
    canal.port1.onmessage = (e) => {
      clearTimeout(t);
      resolver(e.data as T);
    };
    sw.postMessage(mensaje, [canal.port2]);
  });
}

/** true si la app (web) está controlada por el service worker y puede abrir sin red. */
export function hayServiceWorker() {
  return typeof navigator !== "undefined" && Boolean(navigator.serviceWorker?.controller);
}

/**
 * Guarda en el service worker la página y todos los recursos de código que ya cargó esta pestaña.
 * En el APK no hace falta: la app viene dentro del propio APK.
 */
export async function guardarAppSinConexion() {
  if (esNativo() || !hayServiceWorker()) return { ok: false, nuevos: 0 };
  const urls = performance
    .getEntriesByType("resource")
    .map((e) => e.name)
    .filter((u) => u.includes("/_next/static/"));
  // Los <script> y <link> de la página también, por si el navegador ya limpió el registro de recursos
  document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>("script[src], link[href]").forEach((el) => {
    const u = "src" in el && el.src ? el.src : (el as HTMLLinkElement).href;
    if (u?.includes("/_next/static/")) urls.push(u);
  });
  const r = await pedirAlSw<{ ok: boolean; nuevos: number }>({ tipo: "precargar", urls: [...new Set(urls)] });
  return r ?? { ok: false, nuevos: 0 };
}

const bytesTexto = (s: string | null) => (s ? s.length * 2 : 0); // localStorage guarda UTF-16

/** Tamaño aproximado de lo guardado: datos (localStorage) y archivos de la app (Cache Storage). */
export async function medirCache(): Promise<{ datos: number; archivos: number | null; total: number | null }> {
  let datos = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith("prodo-")) datos += bytesTexto(k) + bytesTexto(localStorage.getItem(k));
    }
  } catch {
    /* sin acceso */
  }
  let archivos: number | null = null;
  if (typeof caches !== "undefined") {
    try {
      archivos = 0;
      for (const nombre of await caches.keys()) {
        if (!nombre.startsWith("prodo-")) continue;
        const cache = await caches.open(nombre);
        for (const req of await cache.keys()) {
          const r = await cache.match(req);
          const largo = Number(r?.headers.get("content-length"));
          // Sin content-length (respuestas comprimidas o en trozos): se mide el cuerpo
          archivos += largo > 0 ? largo : r && r.type !== "opaque" ? (await r.clone().blob()).size : 0;
        }
      }
    } catch {
      archivos = null;
    }
  }
  let total: number | null = null;
  try {
    total = (await navigator.storage?.estimate?.())?.usage ?? null;
  } catch {
    total = null;
  }
  return { datos, archivos, total };
}

/** 1536 → "1,5 KB" */
export function formatearBytes(n: number) {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString("es", { maximumFractionDigits: v < 10 ? 1 : 0 })} ${u[i]}`;
}
