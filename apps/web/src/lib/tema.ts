"use client";
import { registerPlugin } from "@capacitor/core";
import { esNativo } from "./plataforma";
import {
  aplicarAlDocumento,
  avisarApariencia,
  esDeNoche,
  temaEfectivo,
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
  horarioNoche(o: { desde: string; hasta: string }): Promise<void>;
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
  guardarHorarioNativo(a);
}

/** Vuelve a aplicar lo guardado: al cambiar el modo claro/oscuro del equipo (tema "Sistema"). */
export function reaplicarApariencia() {
  const a = leerApariencia();
  aplicarAlDocumento(a);
  sincronizarBarrasSistema();
  guardarHorarioNativo(a);
}

let nocheAntes: boolean | undefined;

/** Al empezar o terminar el horario nocturno (o si cambió el reloj) vuelve a aplicar el tema. */
export function revisarHorarioNocturno() {
  const a = leerApariencia();
  const noche = esDeNoche(a);
  const mismoTema = temaEfectivo(a) === document.documentElement.getAttribute("data-tema");
  // Con un tema ya oscuro no cambia nada a la vista, pero Ajustes debe enterarse
  if (mismoTema && noche === nocheAntes) return;
  nocheAntes = noche;
  if (!mismoTema) reaplicarApariencia();
  avisarApariencia();
}

/** El APK recuerda el horario para abrir ya oscuro, antes de cargar la web. */
function guardarHorarioNativo(a: Apariencia) {
  if (!esNativo()) return;
  ProdoSistema.horarioNoche({
    desde: a.noche ? a.nocheDesde : "",
    hasta: a.noche ? a.nocheHasta : "",
  }).catch(() => {});
}

/** En el APK pinta la barra de estado y la de navegación con el fondo de la app. */
export function sincronizarBarrasSistema() {
  if (!esNativo()) return;
  const fondo = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  const claro = !document.documentElement.classList.contains("dark");
  // APK viejo sin el plugin: no pasa nada
  ProdoSistema.colores({ fondo: fondo || (claro ? "#f6f6f1" : "#0b0b0d"), claro }).catch(() => {});
}
