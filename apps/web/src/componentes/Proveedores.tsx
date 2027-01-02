"use client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useEffect, useState, type ReactNode } from "react";
import { reaplicarApariencia, revisarHorarioNocturno } from "@/lib/tema";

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
    // Tema "Sistema": alterna claro/oscuro con el equipo; en el APK, barras con el fondo de la app
    reaplicarApariencia();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", reaplicarApariencia);
    // Oscuro de noche: se revisa con la app abierta y al volver a ella
    const reloj = setInterval(revisarHorarioNocturno, 15_000);
    document.addEventListener("visibilitychange", revisarHorarioNocturno);
    window.addEventListener("focus", revisarHorarioNocturno);
    return () => {
      mq.removeEventListener("change", reaplicarApariencia);
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", revisarHorarioNocturno);
      window.removeEventListener("focus", revisarHorarioNocturno);
    };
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
