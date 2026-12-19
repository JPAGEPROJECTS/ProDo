"use client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useEffect, useState, type ReactNode } from "react";
import { sincronizarBarrasSistema } from "@/lib/tema";

const SEMANA = 7 * 24 * 60 * 60 * 1000;
export const CLAVE_CACHE = "prodo-cache";

export function Proveedores({ children }: { children: ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // gcTime largo: lo que se guarda en el equipo debe seguir vivo para verse sin conexión
          queries: { staleTime: 30_000, gcTime: SEMANA, refetchOnWindowFocus: true, retry: 1 },
          // Las escrituras deciden solas qué hacer sin red (sinConexion.ts), no se pausan
          mutations: { networkMode: "always" },
        },
      }),
  );
  // Caché en localStorage: las vistas ya abiertas se ven sin conexión
  const [persistidor] = useState(() =>
    createSyncStoragePersister({
      storage: typeof window !== "undefined" ? window.localStorage : undefined,
      key: CLAVE_CACHE,
      throttleTime: 1000,
    }),
  );
  useEffect(() => {
    // En el APK, barras del sistema con el fondo de la app (y al cambiar el tema del sistema)
    sincronizarBarrasSistema();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", sincronizarBarrasSistema);
    return () => mq.removeEventListener("change", sincronizarBarrasSistema);
  }, []);
  useEffect(() => {
    // Service worker de la PWA (solo web; en el APK no hace falta)
    const nativo = (
      window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
    ).Capacitor?.isNativePlatform?.();
    const seguro = location.protocol === "https:" || location.hostname === "localhost";
    if (!nativo && seguro && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return (
    <PersistQueryClientProvider
      client={qc}
      persistOptions={{ persister: persistidor, maxAge: SEMANA, buster: "v1" }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
