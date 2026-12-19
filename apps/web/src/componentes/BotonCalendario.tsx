"use client";
// Botón "Añadir al calendario" del editor de tareas, con un menú corto.
import { CalendarPlus, Download, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { abrirGoogleCalendar, descargarIcs, type TareaCalendario } from "@/lib/calendario";

export function BotonCalendario({ tarea }: { tarea: TareaCalendario }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);

  async function hacer(f: (t: TareaCalendario) => Promise<unknown>) {
    setAbierto(false);
    try {
      await f(tarea);
    } catch (e) {
      alert("No se pudo añadir al calendario: " + (e as Error).message);
    }
  }

  const opcion =
    "flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[15px] transition-colors duration-150 hover:bg-surface-2 active:bg-surface-3";

  return (
    <div ref={caja} className="relative">
      <button
        className={`boton-icono ${abierto ? "bg-surface-2 text-text" : ""}`}
        aria-label="Añadir al calendario"
        aria-haspopup="menu"
        aria-expanded={abierto}
        title="Añadir al calendario"
        onClick={() => setAbierto(!abierto)}
      >
        <CalendarPlus size={20} strokeWidth={1.8} />
      </button>
      {abierto && (
        <div
          role="menu"
          className="animar-aparecer absolute top-full right-0 z-30 mt-1.5 w-64 rounded-[14px] border border-line-2 bg-sheet p-1 shadow-lg"
        >
          <p className="px-3 pt-2 pb-1 text-xs text-muted">
            {tarea.fecha_limite
              ? "Se agenda a la hora límite de la tarea."
              : "Sin fecha límite: se agenda hoy, todo el día."}
          </p>
          <button role="menuitem" className={opcion} onClick={() => hacer(abrirGoogleCalendar)}>
            <ExternalLink size={18} strokeWidth={1.8} className="text-muted" aria-hidden />
            Google Calendar
          </button>
          <button role="menuitem" className={opcion} onClick={() => hacer(descargarIcs)}>
            <Download size={18} strokeWidth={1.8} className="text-muted" aria-hidden />
            Otro calendario (.ics)
          </button>
        </div>
      )}
    </div>
  );
}
