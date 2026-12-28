"use client";
// Botón "Añadir al calendario" del editor de tareas, con un menú corto, y el menú "Más acciones"
// que reúne las acciones secundarias cuando el editor es angosto.
import { CalendarPlus, Download, ExternalLink, MoreHorizontal, Pin, Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { abrirGoogleCalendar, descargarIcs, type TareaCalendario } from "@/lib/calendario";

const opcion =
  "flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[15px] transition-colors duration-150 hover:bg-surface-2 active:bg-surface-3";
const panel =
  "animar-aparecer absolute top-full right-0 z-30 mt-1.5 max-h-[70dvh] w-64 overflow-y-auto rounded-[14px] border border-line-2 bg-sheet p-1 shadow-lg";

/** Menú desplegable que se cierra al tocar fuera o con Escape. */
function useMenu() {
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

  return { abierto, setAbierto, caja };
}

async function agendar(tarea: TareaCalendario, f: (t: TareaCalendario) => Promise<unknown>) {
  try {
    await f(tarea);
  } catch (e) {
    alert("No se pudo añadir al calendario: " + (e as Error).message);
  }
}

function OpcionesCalendario({ tarea, cerrar }: { tarea: TareaCalendario; cerrar: () => void }) {
  const hacer = (f: (t: TareaCalendario) => Promise<unknown>) => {
    cerrar();
    void agendar(tarea, f);
  };
  return (
    <>
      <p className="px-3 pt-2 pb-1 text-xs text-muted">
        {tarea.fecha_limite
          ? "Se agenda a la hora límite de la tarea."
          : "Sin fecha límite: se agenda hoy, todo el día."}
      </p>
      <button role="menuitem" className={opcion} onClick={() => hacer(abrirGoogleCalendar)}>
        <ExternalLink size={18} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden />
        Google Calendar
      </button>
      <button role="menuitem" className={opcion} onClick={() => hacer(descargarIcs)}>
        <Download size={18} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden />
        Otro calendario (.ics)
      </button>
    </>
  );
}

export function MenuMas({
  tarea,
  fijar,
  enfocar,
}: {
  tarea: TareaCalendario & { fijada: boolean };
  /** Sin permiso para fijar o sin modo enfoque, la opción no aparece. */
  fijar?: () => void;
  enfocar?: () => void;
}) {
  const { abierto, setAbierto, caja } = useMenu();
  return (
    <div ref={caja} className="relative">
      <button
        className={`boton-icono ${abierto ? "bg-surface-2 text-text" : ""}`}
        aria-label="Más acciones"
        aria-haspopup="menu"
        aria-expanded={abierto}
        title="Más acciones"
        onClick={() => setAbierto(!abierto)}
      >
        <MoreHorizontal size={20} strokeWidth={1.8} />
      </button>
      {abierto && (
        <div role="menu" className={panel}>
          {fijar && (
            <button
              role="menuitem"
              className={opcion}
              onClick={() => {
                setAbierto(false);
                fijar();
              }}
            >
              <Pin size={18} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden />
              {tarea.fijada ? "Desfijar" : "Fijar arriba de la lista"}
            </button>
          )}
          {enfocar && (
            <button
              role="menuitem"
              className={opcion}
              onClick={() => {
                setAbierto(false);
                enfocar();
              }}
            >
              <Timer size={18} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden />
              Modo enfoque
            </button>
          )}
          {(fijar || enfocar) && <div className="mx-2 my-1 border-t border-line" />}
          <OpcionesCalendario tarea={tarea} cerrar={() => setAbierto(false)} />
        </div>
      )}
    </div>
  );
}

export function BotonCalendario({ tarea }: { tarea: TareaCalendario }) {
  const { abierto, setAbierto, caja } = useMenu();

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
        <div role="menu" className={panel}>
          <OpcionesCalendario tarea={tarea} cerrar={() => setAbierto(false)} />
        </div>
      )}
    </div>
  );
}
