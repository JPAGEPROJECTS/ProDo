"use client";
// Web (PWA): aviso discreto cuando hay un despliegue más nuevo que el de esta pestaña.
import { RefreshCw, X } from "lucide-react";
import { useState } from "react";
import { actualizarWeb, useNuevaVersionWeb } from "@/lib/actualizacion";
import { esNativo } from "@/lib/plataforma";
import { useEstadoSync } from "@/lib/sinConexion";

export function AvisoVersionWeb() {
  const hayNueva = useNuevaVersionWeb();
  const { sincronizando } = useEstadoSync();
  const [cerrado, setCerrado] = useState(false);
  if (esNativo() || !hayNueva || cerrado) return null;
  return (
    <div
      role="status"
      className="animar-aparecer mx-4 mt-2 flex items-center gap-1 rounded-[14px] border border-accent-line bg-accent-soft pl-3.5"
    >
      <button
        className="flex min-h-[52px] flex-1 items-center gap-3 text-left disabled:opacity-60"
        onClick={actualizarWeb}
        disabled={sincronizando}
        aria-label="Nueva versión disponible. Actualizar"
      >
        <RefreshCw size={18} strokeWidth={2} className="shrink-0 text-accent-text" />
        <span className="flex flex-col">
          <span className="text-sm font-semibold text-text">Nueva versión disponible</span>
          <span className="text-xs text-text-2">
            {sincronizando ? "Esperando a terminar de sincronizar…" : "Toca para actualizar"}
          </span>
        </span>
      </button>
      <button className="boton-icono shrink-0" aria-label="Ocultar aviso" onClick={() => setCerrado(true)}>
        <X size={18} strokeWidth={2} />
      </button>
    </div>
  );
}
