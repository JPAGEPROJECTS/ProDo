"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";

export function Proveedores({ children }: { children: ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 } },
      }),
  );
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
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
