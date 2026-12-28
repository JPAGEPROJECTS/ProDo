"use client";
import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";

/** Hoja inferior en el celular, diálogo centrado en escritorio. */
export function Modal({
  titulo,
  onCerrar,
  children,
  sinCabecera,
}: {
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
  sinCabecera?: boolean;
}) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onCerrar]);
  return (
    <div
      className="animar-aparecer fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center"
      onClick={onCerrar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="animar-subir max-h-[92dvh] w-full overflow-x-hidden overflow-y-auto rounded-t-[28px] border-t border-line-2 bg-sheet px-[18px] pt-2.5 sm:max-w-md sm:rounded-[20px] sm:border sm:pt-4"
        style={{ paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-[5px] w-10 rounded-full bg-line-2 sm:hidden" aria-hidden />
        {!sinCabecera && (
          <div className="mb-4 flex items-center justify-between gap-3 [@media(max-height:560px)]:sticky [@media(max-height:560px)]:top-0 [@media(max-height:560px)]:z-10 [@media(max-height:560px)]:bg-sheet">
            <h2 className="line-clamp-3 min-w-0 text-[21px] font-semibold tracking-[-0.015em] [overflow-wrap:anywhere]">{titulo}</h2>
            <button className="boton-icono -mr-2" onClick={onCerrar} aria-label="Cerrar">
              <X size={20} strokeWidth={1.8} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
