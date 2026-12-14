import type { Color } from "@prodo/core";
import type { CSSProperties } from "react";

/** Cada color del enum color_app apunta a un token CSS (ver globals.css). */
export const COLOR: Record<Color, { css: string; nombre: string }> = {
  ninguno: { css: "var(--line-2)", nombre: "Sin color" },
  rojo: { css: "var(--c-red)", nombre: "Rojo" },
  naranja: { css: "var(--c-coral)", nombre: "Naranja" },
  amarillo: { css: "var(--c-amber)", nombre: "Amarillo" },
  verde: { css: "var(--c-mint)", nombre: "Verde" },
  azul: { css: "var(--c-sky)", nombre: "Azul" },
  morado: { css: "var(--c-violet)", nombre: "Morado" },
  rosado: { css: "var(--c-pink)", nombre: "Rosado" },
  gris: { css: "var(--c-gray)", nombre: "Gris" },
};

/** Variable --tc (color de la tarea/grupo) para usar en estilos en línea. */
export function tc(c: Color | string | null | undefined): CSSProperties {
  const color = c && c !== "ninguno" ? COLOR[c as Color]?.css : undefined;
  if (!color) return { "--tc": "transparent" } as CSSProperties;
  return { "--tc": color, "--tc-line": color, "--tc-fill": color } as CSSProperties;
}

/** Fondo suave del color (para bloques coloreados). */
export function fondoSuave(c: Color) {
  return c === "ninguno" ? undefined : `color-mix(in srgb, ${COLOR[c].css} 12%, transparent)`;
}
