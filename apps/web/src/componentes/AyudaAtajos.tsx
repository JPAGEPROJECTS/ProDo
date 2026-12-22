"use client";
// Panel de ayuda ("?"): sale de la misma lista que los listeners (lib/atajos.ts).
import { ATAJOS, nombreTecla, type Atajo } from "@/lib/atajos";
import { Modal } from "./Modal";

export const TECLA =
  "inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-line-2 bg-surface-2 px-1.5 font-sans text-[11px] font-semibold text-text-2 tabular-nums";

const GRUPOS: Atajo["grupo"][] = ["General", "Navegación"];

export function AyudaAtajos({ onCerrar }: { onCerrar: () => void }) {
  return (
    <Modal titulo="Atajos de teclado" onCerrar={onCerrar}>
      {GRUPOS.map((g) => (
        <section key={g} className="mb-5">
          <h3 className="etiqueta-seccion mb-1.5">{g}</h3>
          <dl className="tarjeta px-3.5">
            {ATAJOS.filter((a) => a.grupo === g).map((a) => (
              <div
                key={a.id}
                className="flex min-h-11 items-center justify-between gap-3 border-b border-line last:border-b-0"
              >
                <dt className="text-sm text-text">{a.descripcion}</dt>
                <dd className="flex shrink-0 items-center gap-1 text-xs text-muted">
                  {a.teclas.map((t, i) => (
                    <span key={t} className="flex items-center gap-1">
                      {i > 0 && <span>luego</span>}
                      <kbd className={TECLA}>{nombreTecla(t)}</kbd>
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p className="text-xs text-text-2">
        Las teclas sueltas no se activan mientras escribes en un campo. Al crear una tarea puedes
        escribir fechas como “mañana a las 5”, “el viernes”, “15/12” o “cada lunes”.
      </p>
    </Modal>
  );
}
