"use client";
// Franja del editor de tareas que dice de quién es la tarea compartida, con quién está compartida
// y quién la completó.
import { ChevronRight, CircleCheck } from "lucide-react";
import { nombreCorto, nombreDe } from "@/lib/compartidas";
import { useMapaCompartidos, useParticipacion, type TareaDetalle } from "@/lib/datos";
import { useSesion } from "@/lib/sesion";
import { AvatarPersona, PilaAvatares } from "./ui";

function haceCuanto(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short" });
}

export function BarraCompartida({
  tarea,
  onGestionar,
}: {
  tarea: TareaDetalle;
  /** Solo para el dueño: abre el diálogo de compartir. */
  onGestionar?: () => void;
}) {
  const part = useParticipacion(tarea);
  const { data: mapa } = useMapaCompartidos();
  const { sesion } = useSesion();
  if (!part) return null;

  const quienCompleto =
    tarea.completada && tarea.completada_por
      ? tarea.completada_por === sesion?.user.id
        ? "ti"
        : nombreCorto(mapa?.personas.find((p) => p.id === tarea.completada_por))
      : null;

  const contenido =
    part.tipo === "recibida" ? (
      <>
        <AvatarPersona
          id={part.dueno?.id ?? tarea.dueno_id}
          texto={nombreDe(part.dueno)}
          insignia
          tam={30}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">
            Te la compartió {nombreDe(part.dueno)}
          </span>
          <span className="block text-xs text-muted">
            {tarea.rol === "lector" ? "Solo puedes verla" : "Puedes verla, editarla y completarla"}
          </span>
        </span>
      </>
    ) : (
      <>
        <PilaAvatares
          tam={30}
          personas={part.personas.map((p) => ({ id: p.id, texto: nombreDe(p) }))}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">
            Compartida con {part.personas.length === 1 ? nombreDe(part.personas[0]) : `${part.personas.length} personas`}
          </span>
          <span className="block truncate text-xs text-muted">
            {part.personas.length > 1
              ? part.personas.map(nombreCorto).join(", ")
              : "Si alguien la completa, se marca para todos"}
          </span>
        </span>
        {onGestionar && <ChevronRight size={18} strokeWidth={1.8} className="text-muted" aria-hidden />}
      </>
    );

  const clase =
    "flex min-h-12 w-full items-center gap-3 rounded-[14px] border border-line bg-surface/70 px-3 py-2 text-left";
  return (
    <div className="mt-4 flex flex-col gap-2">
      {onGestionar && part.tipo === "enviada" ? (
        <button
          className={`${clase} transition-colors duration-150 hover:border-line-2 focus-visible:outline-2 focus-visible:outline-accent`}
          onClick={onGestionar}
          aria-label="Ver y cambiar con quién está compartida"
        >
          {contenido}
        </button>
      ) : (
        <div className={clase}>{contenido}</div>
      )}
      {quienCompleto && (
        <p className="flex items-center gap-1.5 px-1 text-xs text-muted">
          <CircleCheck size={14} strokeWidth={2} className="text-accent-text" aria-hidden />
          Completada por {quienCompleto}
          {tarea.completada_en && <span className="tabular-nums">· {haceCuanto(tarea.completada_en)}</span>}
        </p>
      )}
    </div>
  );
}
