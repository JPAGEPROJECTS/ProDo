"use client";
// Píldora de la cabecera con el estado de la conexión y de la cola de cambios.
// Solo aparece si hay algo que contar; el contenedor (aria-live) siempre existe para los lectores de pantalla.
import { CircleAlert, CloudCheck, CloudOff, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useEnLinea, useEstadoSync } from "@/lib/sinConexion";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Marca para que Ajustes abra directo en la sección "Sin conexión". */
let irASinConexion = false;
export function pedirSeccionSinConexion() {
  irASinConexion = true;
}
export function tomarSeccionSinConexion() {
  const v = irASinConexion;
  irASinConexion = false;
  return v;
}

export function EstadoConexion({ onAbrir }: { onAbrir?: () => void }) {
  const enLinea = useEnLinea();
  const { pendientes, fallidos, sincronizando, error, ultimaSync } = useEstadoSync();
  // "Todo sincronizado" solo tras una sincronización de esta sesión, durante unos segundos
  const [syncAlAbrir] = useState(ultimaSync);
  const [syncVisto, setSyncVisto] = useState<number | null>(null);
  const recienSincronizado =
    ultimaSync !== null && ultimaSync !== syncAlAbrir && ultimaSync !== syncVisto && pendientes === 0 && !sincronizando;
  useEffect(() => {
    if (!recienSincronizado) return;
    const t = setTimeout(() => setSyncVisto(ultimaSync), 2500);
    return () => clearTimeout(t);
  }, [recienSincronizado, ultimaSync]);

  const abrir = () => {
    pedirSeccionSinConexion();
    onAbrir?.();
  };
  const base =
    "chip animar-aparecer h-8 max-w-full transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  let contenido: React.ReactNode = null;
  if (fallidos > 0) {
    contenido = (
      <button
        className={`${base} !bg-overdue-soft !text-overdue hover:brightness-110`}
        onClick={abrir}
        aria-label={`${error ?? plural(fallidos, "cambio no se pudo aplicar", "cambios no se pudieron aplicar")}. Ver detalles`}
      >
        <CircleAlert size={14} strokeWidth={2} className="shrink-0" />
        <span className="truncate">{plural(fallidos, "cambio con error", "cambios con error")}</span>
      </button>
    );
  } else if (!enLinea) {
    contenido = (
      <button className={`${base} hover:bg-surface-3`} onClick={abrir} aria-label="Sin conexión. Ver cambios pendientes">
        <CloudOff size={14} strokeWidth={2} className="shrink-0" />
        <span className="truncate">
          Sin conexión{pendientes > 0 ? ` · ${plural(pendientes, "cambio pendiente", "cambios pendientes")}` : ""}
        </span>
      </button>
    );
  } else if (pendientes > 0 || sincronizando) {
    contenido = (
      <button className={`${base} hover:bg-surface-3`} onClick={abrir} aria-label="Sincronizando. Ver cambios pendientes">
        <RefreshCw size={14} strokeWidth={2} className="shrink-0 motion-safe:animate-spin" />
        <span className="truncate">Sincronizando…{pendientes ? ` ${pendientes}` : ""}</span>
      </button>
    );
  } else if (recienSincronizado) {
    contenido = (
      <span className={`${base} !bg-accent-soft !text-accent-text`}>
        <CloudCheck size={14} strokeWidth={2} className="shrink-0" />
        <span className="truncate">Todo sincronizado</span>
      </span>
    );
  }

  return (
    <div role="status" aria-live="polite" className="flex min-w-0 max-w-[62%] justify-center">
      {contenido}
    </div>
  );
}
