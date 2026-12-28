"use client";
// Tarea compartida en el editor: un botón con avatar en la cabecera (de quién es o con quién está
// compartida) y, si está completada, quién la completó.
import { CircleCheck, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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

export function BotonCompartida({
  tarea,
  onGestionar,
}: {
  tarea: TareaDetalle;
  /** Solo para el dueño: abre el diálogo de compartir. */
  onGestionar?: () => void;
}) {
  const part = useParticipacion(tarea);
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  // Se cierra al tocar fuera o con Escape
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => !caja.current?.contains(e.target as Node) && setAbierto(false);
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [abierto]);

  if (part?.tipo === "recibida") {
    const texto = `Te la compartió ${nombreDe(part.dueno)}`;
    return (
      <div ref={caja} className="relative">
        <button
          className={`boton-icono ${abierto ? "bg-surface-2" : ""}`}
          aria-label={texto}
          aria-expanded={abierto}
          title={texto}
          onClick={() => setAbierto(!abierto)}
        >
          <AvatarPersona id={part.dueno?.id ?? tarea.dueno_id} texto={nombreDe(part.dueno)} insignia tam={28} />
        </button>
        {abierto && (
          <div className="animar-aparecer absolute top-12 right-0 z-30 w-60 rounded-[14px] border border-line-2 bg-sheet px-3 py-2.5 shadow-2xl">
            <p className="text-sm font-semibold break-words">{texto}</p>
            <p className="text-xs text-muted">
              {tarea.rol === "lector" ? "Solo puedes verla" : "Puedes verla, editarla y completarla"}
            </p>
          </div>
        )}
      </div>
    );
  }

  if (!onGestionar) return null;
  const texto = part
    ? `Compartida con ${part.personas.map(nombreCorto).join(", ")}`
    : "Compartir";
  return (
    <button className="boton-icono" aria-label={texto} title={texto} onClick={onGestionar}>
      {part ? (
        <PilaAvatares tam={24} max={1} personas={part.personas.map((p) => ({ id: p.id, texto: nombreDe(p) }))} />
      ) : (
        <Users size={20} strokeWidth={1.8} />
      )}
    </button>
  );
}

export function CompletadaPor({ tarea }: { tarea: TareaDetalle }) {
  const part = useParticipacion(tarea);
  const { data: mapa } = useMapaCompartidos();
  const { sesion } = useSesion();
  if (!part || !tarea.completada || !tarea.completada_por) return null;
  const quien =
    tarea.completada_por === sesion?.user.id
      ? "ti"
      : nombreCorto(mapa?.personas.find((p) => p.id === tarea.completada_por));
  return (
    <p className="mt-3 ml-9 flex items-center gap-1.5 text-xs text-muted">
      <CircleCheck size={14} strokeWidth={2} className="text-accent-text" aria-hidden />
      Completada por {quien}
      {tarea.completada_en && <span className="tabular-nums">· {haceCuanto(tarea.completada_en)}</span>}
    </p>
  );
}
