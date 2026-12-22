"use client";
// Actualizaciones del APK: compara la versión con la que se compiló esta app
// con /descargas/version.json del despliegue web (lo escribe scripts/build-apk.mjs).
import { Browser } from "@capacitor/browser";
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { leerConfig } from "./config";
import { esNativo } from "./plataforma";

/** Versión de este APK (fecha de compilación, p. ej. 202612141441). Vacía en la web. */
export const VERSION_APP = process.env.NEXT_PUBLIC_VERSION_APP ?? "";

const WEB_POR_DEFECTO = "https://prodo-one.vercel.app";

export function baseWeb() {
  return (leerConfig()?.apiUrl || WEB_POR_DEFECTO).replace(/\/$/, "");
}

export const urlDescarga = () => `${baseWeb()}/descargas/ProDo.apk`;

/** "202612141441" → "14/12/2026 14:41" (UTC). */
export function formatearVersion(v: string) {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : v;
}

/** En el APK: consulta si hay una versión publicada más nueva. */
export function useActualizacion() {
  const { data } = useQuery({
    queryKey: ["version-apk"],
    enabled: esNativo(),
    staleTime: 30 * 60_000,
    retry: false,
    queryFn: async () => {
      const r = await fetch(`${baseWeb()}/descargas/version.json`, { cache: "no-store" });
      if (!r.ok) return null;
      return ((await r.json()) as { version?: string }).version ?? null;
    },
  });
  const publicada = data ?? null;
  return {
    publicada,
    hayNueva: Boolean(publicada && VERSION_APP && publicada > VERSION_APP),
  };
}

/** Abre la descarga del APK en el navegador (Android pide instalar al terminar). */
export function descargarActualizacion() {
  return Browser.open({ url: urlDescarga() });
}

// ---------- Web (PWA): aviso de nueva versión desplegada ----------

/** Id del build de Next en un HTML o en el payload RSC ("b":"…"). */
function buildDe(texto: string) {
  return texto.match(/\\?"b\\?":\\?"([A-Za-z0-9_-]{6,})\\?"/)?.[1] ?? null;
}

let buildCargado: string | null | undefined;

/** Build con el que se cargó esta pestaña (leído de los scripts en línea de la página). */
export function buildActual() {
  if (buildCargado !== undefined) return buildCargado;
  buildCargado = null;
  if (typeof document === "undefined") return null;
  for (const s of document.querySelectorAll("script:not([src])")) {
    const b = buildDe(s.textContent ?? "");
    if (b) {
      buildCargado = b;
      break;
    }
  }
  return buildCargado;
}

const oyentesVersion = new Set<() => void>();
let hayVersionWeb = false;

function marcarNueva(build: string | null) {
  const actual = buildActual();
  if (!build || !actual || build === actual || build === "development" || hayVersionWeb) return;
  hayVersionWeb = true;
  oyentesVersion.forEach((f) => f());
}

async function revisarVersionWeb() {
  if (!navigator.onLine || document.visibilityState !== "visible" || !buildActual()) return;
  try {
    const r = await fetch("/", { cache: "no-store", credentials: "same-origin" });
    if (r.ok) marcarNueva(buildDe(await r.text()));
  } catch {
    /* sin red: se revisa luego */
  }
}

/**
 * En la web: true cuando hay un despliegue más nuevo que el de esta pestaña. Revisa al volver a
 * primer plano, cada 15 minutos y cuando el service worker avisa ("nueva-version").
 */
export function useNuevaVersionWeb() {
  return useSyncExternalStore(
    (f) => {
      oyentesVersion.add(f);
      if (oyentesVersion.size === 1) iniciarRevision();
      return () => {
        oyentesVersion.delete(f);
        if (oyentesVersion.size === 0) detenerRevision?.();
      };
    },
    () => hayVersionWeb,
    () => false,
  );
}

let detenerRevision: (() => void) | null = null;

function iniciarRevision() {
  if (esNativo() || typeof window === "undefined") return;
  const alVolver = () => void revisarVersionWeb();
  const alMensaje = (e: MessageEvent) => {
    if (e.data?.tipo === "nueva-version") marcarNueva(e.data.build ?? null);
  };
  document.addEventListener("visibilitychange", alVolver);
  navigator.serviceWorker?.addEventListener("message", alMensaje);
  const reloj = setInterval(alVolver, 15 * 60_000);
  const primera = setTimeout(alVolver, 60_000);
  detenerRevision = () => {
    document.removeEventListener("visibilitychange", alVolver);
    navigator.serviceWorker?.removeEventListener("message", alMensaje);
    clearInterval(reloj);
    clearTimeout(primera);
    detenerRevision = null;
  };
}

/** Recarga para usar la versión nueva (las páginas van por red primero en el service worker). */
export function actualizarWeb() {
  location.reload();
}
