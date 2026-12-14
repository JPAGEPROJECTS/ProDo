"use client";
import { COLORES, type Color } from "@prodo/core";
import { COLOR } from "@/lib/colores";

export function SelectorColor({ valor, onCambio }: { valor: Color; onCambio: (c: Color) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color">
      {COLORES.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={valor === c}
          title={COLOR[c].nombre}
          onClick={() => onCambio(c)}
          className={`h-7 w-7 rounded-full ${COLOR[c].punto} ${
            valor === c ? "ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-zinc-900" : ""
          } ${c === "ninguno" ? "border border-dashed border-zinc-400 bg-transparent!" : ""}`}
        />
      ))}
    </div>
  );
}
