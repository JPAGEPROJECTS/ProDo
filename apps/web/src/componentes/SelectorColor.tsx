"use client";
import { COLORES, type Color } from "@prodo/core";
import { Check, X } from "lucide-react";
import { COLOR } from "@/lib/colores";

export function SelectorColor({ valor, onCambio }: { valor: Color; onCambio: (c: Color) => void }) {
  return (
    <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Color">
      {COLORES.map((c) => {
        const activo = valor === c;
        if (c === "ninguno") {
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={activo}
              aria-label={COLOR[c].nombre}
              title={COLOR[c].nombre}
              onClick={() => onCambio(c)}
              className={`grid h-[30px] w-[30px] place-items-center rounded-[10px] border-[1.5px] border-dashed text-muted transition ${
                activo ? "border-text-2 text-text" : "border-line-2"
              }`}
            >
              <X size={14} strokeWidth={2} />
            </button>
          );
        }
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={activo}
            aria-label={COLOR[c].nombre}
            title={COLOR[c].nombre}
            onClick={() => onCambio(c)}
            className="grid h-[30px] w-[30px] place-items-center rounded-[10px] text-accent-ink transition duration-150"
            style={{
              background: COLOR[c].css,
              boxShadow: activo ? `0 0 0 2px var(--sheet), 0 0 0 4px ${COLOR[c].css}` : undefined,
            }}
          >
            {activo && <Check size={14} strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}
