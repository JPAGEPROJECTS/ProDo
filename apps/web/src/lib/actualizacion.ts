"use client";
// Actualizaciones del APK: compara la versión con la que se compiló esta app
// con /descargas/version.json del despliegue web (lo escribe scripts/build-apk.mjs).
import { Browser } from "@capacitor/browser";
import { useQuery } from "@tanstack/react-query";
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
