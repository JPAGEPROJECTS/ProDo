import type { Color } from "@prodo/core";

/** Clases de Tailwind para cada color de la paleta fija (enum color_app). */
export const COLOR: Record<
  Color,
  { punto: string; texto: string; fondo: string; borde: string; nombre: string }
> = {
  ninguno: {
    punto: "bg-zinc-300 dark:bg-zinc-600",
    texto: "",
    fondo: "",
    borde: "border-transparent",
    nombre: "Sin color",
  },
  rojo: {
    punto: "bg-red-500",
    texto: "text-red-600 dark:text-red-400",
    fondo: "bg-red-50 dark:bg-red-950/40",
    borde: "border-red-500",
    nombre: "Rojo",
  },
  naranja: {
    punto: "bg-orange-500",
    texto: "text-orange-600 dark:text-orange-400",
    fondo: "bg-orange-50 dark:bg-orange-950/40",
    borde: "border-orange-500",
    nombre: "Naranja",
  },
  amarillo: {
    punto: "bg-yellow-400",
    texto: "text-yellow-700 dark:text-yellow-300",
    fondo: "bg-yellow-50 dark:bg-yellow-950/40",
    borde: "border-yellow-400",
    nombre: "Amarillo",
  },
  verde: {
    punto: "bg-green-500",
    texto: "text-green-700 dark:text-green-400",
    fondo: "bg-green-50 dark:bg-green-950/40",
    borde: "border-green-500",
    nombre: "Verde",
  },
  azul: {
    punto: "bg-blue-500",
    texto: "text-blue-600 dark:text-blue-400",
    fondo: "bg-blue-50 dark:bg-blue-950/40",
    borde: "border-blue-500",
    nombre: "Azul",
  },
  morado: {
    punto: "bg-purple-500",
    texto: "text-purple-600 dark:text-purple-400",
    fondo: "bg-purple-50 dark:bg-purple-950/40",
    borde: "border-purple-500",
    nombre: "Morado",
  },
  rosado: {
    punto: "bg-pink-500",
    texto: "text-pink-600 dark:text-pink-400",
    fondo: "bg-pink-50 dark:bg-pink-950/40",
    borde: "border-pink-500",
    nombre: "Rosado",
  },
  gris: {
    punto: "bg-zinc-500",
    texto: "text-zinc-600 dark:text-zinc-400",
    fondo: "bg-zinc-100 dark:bg-zinc-800/60",
    borde: "border-zinc-500",
    nombre: "Gris",
  },
};
