"use client";
// Progreso discreto de la meta diaria en la vista Hoy (se activa en Estadísticas).
import { Target } from "lucide-react";
import { useMemo } from "react";
import { fechasCompletadas, inicioDia } from "@/lib/estadisticas";
import { navegar } from "@/lib/ruta";
import { useMetaDiaria, useTareasEstadisticas } from "./Estadisticas";

export function MetaHoy() {
  const meta = useMetaDiaria();
  return meta.activa ? <Progreso cantidad={meta.cantidad} /> : null;
}

function Progreso({ cantidad }: { cantidad: number }) {
  const { uid, tareas } = useTareasEstadisticas();
  const hechas = useMemo(() => {
    if (!uid) return 0;
    const hoy = inicioDia(new Date());
    return fechasCompletadas(tareas, uid).filter((d) => d >= hoy).length;
  }, [uid, tareas]);
  const cumplida = hechas >= cantidad;
  return (
    <button
      className="mx-4 mb-3 flex min-h-11 w-[calc(100%-2rem)] items-center gap-3 rounded-xl px-1 text-left"
      onClick={() => navegar({ vista: "estadisticas" })}
      aria-label={`Meta diaria: ${hechas} de ${cantidad} tareas. Ver estadísticas`}
    >
      <Target size={16} strokeWidth={2} className={cumplida ? "text-accent-text" : "text-muted"} />
      <span
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={cantidad}
        aria-valuenow={Math.min(hechas, cantidad)}
      >
        <span
          className="block h-full rounded-full bg-accent-text transition-[width] duration-200"
          style={{ width: `${Math.min(1, hechas / cantidad) * 100}%` }}
        />
      </span>
      <span className="text-xs font-medium text-muted tabular-nums">
        {cumplida ? "Meta cumplida" : `${hechas}/${cantidad} hoy`}
      </span>
    </button>
  );
}
