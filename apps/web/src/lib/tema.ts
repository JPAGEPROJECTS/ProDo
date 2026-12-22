"use client";
import { registerPlugin } from "@capacitor/core";
import { esNativo } from "./plataforma";
import {
  aplicarAlDocumento,
  guardarApariencia,
  leerApariencia,
  type Apariencia,
  type ModoTema,
} from "./apariencia";

/** Tema elegido: uno de los temas de lib/apariencia.ts o "sistema". */
export type Tema = ModoTema;

/** Plugin nativo (android/.../sistema/SistemaPlugin): colores de las barras del sistema. */
const ProdoSistema = registerPlugin<{
  colores(o: { fondo: string; claro: boolean }): Promise<void>;
}>("ProdoSistema");

export function leerTema(): Tema {
  return leerApariencia().tema;
}

export function aplicarTema(t: Tema) {
  aplicarApariencia({ ...leerApariencia(), tema: t });
}

/** Guarda y aplica toda la apariencia (tema, texto, densidad…), y repinta las barras del APK. */
export function aplicarApariencia(a: Apariencia) {
  guardarApariencia(a);
  aplicarAlDocumento(a);
  sincronizarBarrasSistema();
}

/** Vuelve a aplicar lo guardado: al cambiar el modo claro/oscuro del equipo (tema "Sistema"). */
export function reaplicarApariencia() {
  aplicarAlDocumento(leerApariencia());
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
