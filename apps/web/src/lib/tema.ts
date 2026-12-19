"use client";
import { registerPlugin } from "@capacitor/core";
import { esNativo } from "./plataforma";

export type Tema = "oscuro" | "claro" | "sistema";

/** Plugin nativo (android/.../sistema/SistemaPlugin): colores de las barras del sistema. */
const ProdoSistema = registerPlugin<{
  colores(o: { fondo: string; claro: boolean }): Promise<void>;
}>("ProdoSistema");

export function leerTema(): Tema {
  return (localStorage.getItem("prodo-tema") as Tema | null) ?? "oscuro";
}

export function aplicarTema(t: Tema) {
  localStorage.setItem("prodo-tema", t);
  const oscuro =
    t === "oscuro" || (t === "sistema" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", oscuro);
  sincronizarBarrasSistema();
}

/** En el APK pinta la barra de estado y la de navegación con el fondo de la app. */
export function sincronizarBarrasSistema() {
  if (!esNativo()) return;
  const fondo = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  const claro = !document.documentElement.classList.contains("dark");
  // APK viejo sin el plugin: no pasa nada
  ProdoSistema.colores({ fondo: fondo || (claro ? "#f6f6f1" : "#0b0b0d"), claro }).catch(() => {});
}
