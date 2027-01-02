// Apariencia: tema, tamaño de texto, densidad, movimiento y tipografía.
// Todo se guarda en el equipo (localStorage, prefijo prodo-) y se aplica como atributos sobre <html>:
//   data-tema, clase .dark (variante dark de Tailwind), data-texto, data-densidad, data-movimiento, data-fuente.
// Los valores de cada tema están en globals.css ([data-tema="…"]).
// "Oscuro de noche" fuerza un tema oscuro en la franja elegida sin tocar el tema guardado.
// Este archivo no toca el DOM al importarse: layout.tsx (servidor) lo usa para el script sin parpadeo.

import { NOCHE_DESDE, NOCHE_HASTA, enHorarioNocturno, esHora } from "@prodo/core";

export const TEMAS = [
  { id: "claro", nombre: "Claro", descripcion: "Papel suave con tinta", oscuro: false },
  { id: "papel", nombre: "Papel", descripcion: "Crema cálido, tinta azul", oscuro: false },
  { id: "sepia", nombre: "Sepia", descripcion: "Pergamino para leer largo", oscuro: false },
  { id: "contraste-claro", nombre: "Alto contraste claro", descripcion: "Blanco y negro, bordes marcados", oscuro: false },
  { id: "oscuro", nombre: "Oscuro", descripcion: "Tinta casi negra", oscuro: true },
  { id: "grafito", nombre: "Grafito", descripcion: "Oscuro azulado y frío", oscuro: true },
  { id: "bosque", nombre: "Bosque", descripcion: "Verde botella profundo", oscuro: true },
  { id: "amoled", nombre: "Negro puro", descripcion: "Para pantallas AMOLED", oscuro: true },
  { id: "contraste-oscuro", nombre: "Alto contraste oscuro", descripcion: "Negro y blanco, bordes marcados", oscuro: true },
] as const;

export type IdTema = (typeof TEMAS)[number]["id"];
/** Lo que se elige: un tema fijo o "sistema" (claro/oscuro según el equipo). */
export type ModoTema = IdTema | "sistema";

export const TAMANOS_TEXTO = [
  { id: "pequeno", nombre: "Pequeño", escala: 0.9 },
  { id: "normal", nombre: "Normal", escala: 1 },
  { id: "grande", nombre: "Grande", escala: 1.125 },
  { id: "muy-grande", nombre: "Muy grande", escala: 1.25 },
] as const;
export type TamanoTexto = (typeof TAMANOS_TEXTO)[number]["id"];

export const DENSIDADES = [
  { id: "comoda", nombre: "Cómoda" },
  { id: "compacta", nombre: "Compacta" },
] as const;
export type Densidad = (typeof DENSIDADES)[number]["id"];

export const FUENTES = [
  { id: "inter", nombre: "Inter", descripcion: "Neutra y precisa", variable: "--font-inter" },
  { id: "legible", nombre: "Atkinson", descripcion: "Hecha para leer con baja visión", variable: "--font-atkinson" },
  { id: "editorial", nombre: "Literata", descripcion: "Serif editorial, cálida", variable: "--font-literata" },
] as const;
export type Fuente = (typeof FUENTES)[number]["id"];

export interface Apariencia {
  tema: ModoTema;
  temaClaro: IdTema;
  temaOscuro: IdTema;
  texto: TamanoTexto;
  densidad: Densidad;
  reducirMovimiento: boolean;
  fuente: Fuente;
  /** Oscuro de noche y sus horas ("HH:MM"). */
  noche: boolean;
  nocheDesde: string;
  nocheHasta: string;
}

export const CLAVES = {
  tema: "prodo-tema",
  temaClaro: "prodo-tema-claro",
  temaOscuro: "prodo-tema-oscuro",
  texto: "prodo-texto",
  densidad: "prodo-densidad",
  movimiento: "prodo-movimiento",
  fuente: "prodo-fuente",
  noche: "prodo-noche",
  nocheDesde: "prodo-noche-desde",
  nocheHasta: "prodo-noche-hasta",
} as const;

export const POR_DEFECTO: Apariencia = {
  tema: "oscuro",
  temaClaro: "claro",
  temaOscuro: "oscuro",
  texto: "normal",
  densidad: "comoda",
  reducirMovimiento: false,
  fuente: "inter",
  noche: false,
  nocheDesde: NOCHE_DESDE,
  nocheHasta: NOCHE_HASTA,
};

const IDS_OSCUROS = TEMAS.filter((t) => t.oscuro).map((t) => t.id as string);
const esTema = (v: unknown): v is IdTema => TEMAS.some((t) => t.id === v);
const de = <T extends string>(lista: readonly { id: T }[], v: string | null, def: T): T =>
  lista.some((x) => x.id === v) ? (v as T) : def;

export function temaOscuro(id: IdTema) {
  return IDS_OSCUROS.includes(id);
}

export function leerApariencia(): Apariencia {
  const ls = localStorage;
  const t = ls.getItem(CLAVES.tema);
  const claro = ls.getItem(CLAVES.temaClaro);
  const oscuro = ls.getItem(CLAVES.temaOscuro);
  const desde = ls.getItem(CLAVES.nocheDesde);
  const hasta = ls.getItem(CLAVES.nocheHasta);
  return {
    tema: t === "sistema" || esTema(t) ? (t as ModoTema) : POR_DEFECTO.tema,
    temaClaro: esTema(claro) && !temaOscuro(claro) ? claro : POR_DEFECTO.temaClaro,
    temaOscuro: esTema(oscuro) && temaOscuro(oscuro) ? oscuro : POR_DEFECTO.temaOscuro,
    texto: de(TAMANOS_TEXTO, ls.getItem(CLAVES.texto), POR_DEFECTO.texto),
    densidad: de(DENSIDADES, ls.getItem(CLAVES.densidad), POR_DEFECTO.densidad),
    reducirMovimiento: ls.getItem(CLAVES.movimiento) === "reducir",
    fuente: de(FUENTES, ls.getItem(CLAVES.fuente), POR_DEFECTO.fuente),
    noche: ls.getItem(CLAVES.noche) === "1",
    nocheDesde: esHora(desde) ? desde : POR_DEFECTO.nocheDesde,
    nocheHasta: esHora(hasta) ? hasta : POR_DEFECTO.nocheHasta,
  };
}

type Eleccion = Pick<Apariencia, "tema" | "temaClaro" | "temaOscuro" | "noche" | "nocheDesde" | "nocheHasta">;

/** El tema que se ve dentro del horario nocturno: si ya era oscuro, el mismo. */
export function temaDeNoche(a: Pick<Apariencia, "tema" | "temaOscuro">): IdTema {
  if (a.tema === "sistema") return a.temaOscuro;
  return temaOscuro(a.tema) ? a.tema : POR_DEFECTO.temaOscuro;
}

/** true si ahora mismo manda "Oscuro de noche". */
export function esDeNoche(a: Eleccion, ahora = new Date()) {
  return a.noche && enHorarioNocturno(ahora, a.nocheDesde, a.nocheHasta);
}

/** El tema que se ve ahora (resuelve "sistema" y el horario nocturno). */
export function temaEfectivo(a: Eleccion): IdTema {
  if (esDeNoche(a)) return temaDeNoche(a);
  if (a.tema !== "sistema") return a.tema;
  return matchMedia("(prefers-color-scheme: dark)").matches ? a.temaOscuro : a.temaClaro;
}

function atributo(nombre: string, valor: string | null) {
  const html = document.documentElement;
  if (valor === null) html.removeAttribute(nombre);
  else html.setAttribute(nombre, valor);
}

/** Aplica al documento (sin guardar). Devuelve el tema efectivo. */
export function aplicarAlDocumento(a: Apariencia): IdTema {
  const id = temaEfectivo(a);
  const html = document.documentElement;
  html.setAttribute("data-tema", id);
  html.classList.toggle("dark", temaOscuro(id));
  atributo("data-texto", a.texto === "normal" ? null : a.texto);
  atributo("data-densidad", a.densidad === "comoda" ? null : a.densidad);
  atributo("data-movimiento", a.reducirMovimiento ? "reducido" : null);
  atributo("data-fuente", a.fuente === "inter" ? null : a.fuente);
  actualizarColorTema();
  return id;
}

/** Se lanza en window cuando la persona cambia la apariencia o el acento en este equipo. */
export const EVENTO_APARIENCIA = "prodo-apariencia";

export function avisarApariencia() {
  window.dispatchEvent(new Event(EVENTO_APARIENCIA));
}

export function guardarApariencia(a: Apariencia) {
  const ls = localStorage;
  ls.setItem(CLAVES.tema, a.tema);
  ls.setItem(CLAVES.temaClaro, a.temaClaro);
  ls.setItem(CLAVES.temaOscuro, a.temaOscuro);
  ls.setItem(CLAVES.texto, a.texto);
  ls.setItem(CLAVES.densidad, a.densidad);
  if (a.reducirMovimiento) ls.setItem(CLAVES.movimiento, "reducir");
  else ls.removeItem(CLAVES.movimiento);
  ls.setItem(CLAVES.fuente, a.fuente);
  if (a.noche) ls.setItem(CLAVES.noche, "1");
  else ls.removeItem(CLAVES.noche);
  ls.setItem(CLAVES.nocheDesde, a.nocheDesde);
  ls.setItem(CLAVES.nocheHasta, a.nocheHasta);
  avisarApariencia();
}

/** meta theme-color = fondo del tema (barra del navegador / PWA). */
export function actualizarColorTema() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  if (!bg) return;
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  if (metas.length === 0) {
    const m = document.createElement("meta");
    m.name = "theme-color";
    m.content = bg;
    document.head.appendChild(m);
  }
  metas.forEach((m) => {
    m.content = bg;
    m.removeAttribute("media");
  });
}

/**
 * Script que corre en <head> antes del primer pintado: aplica tema, acento, texto, densidad,
 * movimiento y fuente leyendo localStorage. Repite la lógica de arriba en ES5 sin dependencias.
 */
export function scriptAparienciaInicial() {
  const oscuros = JSON.stringify(IDS_OSCUROS);
  const temas = JSON.stringify(TEMAS.map((t) => t.id));
  return `(function(){try{var L=localStorage,h=document.documentElement,O=${oscuros},T=${temas};
var t=L.getItem('${CLAVES.tema}')||'${POR_DEFECTO.tema}';
if(t==='sistema'){var d=matchMedia('(prefers-color-scheme: dark)').matches;t=L.getItem(d?'${CLAVES.temaOscuro}':'${CLAVES.temaClaro}')||(d?'oscuro':'claro');if((O.indexOf(t)>=0)!==d)t=d?'oscuro':'claro';}
if(T.indexOf(t)<0)t='${POR_DEFECTO.tema}';
if(L.getItem('${CLAVES.noche}')==='1'&&O.indexOf(t)<0){var R=/^([01]\\d|2[0-3]):[0-5]\\d$/,M=function(k,v){var x=L.getItem(k);x=R.test(x)?x:v;return x.slice(0,2)*60+ +x.slice(3)},
p=M('${CLAVES.nocheDesde}','${NOCHE_DESDE}'),q=M('${CLAVES.nocheHasta}','${NOCHE_HASTA}'),D=new Date(),m=D.getHours()*60+D.getMinutes();
if(p<=q?m>=p&&m<q:m>=p||m<q){var k=L.getItem('${CLAVES.temaOscuro}');t=L.getItem('${CLAVES.tema}')==='sistema'&&O.indexOf(k)>=0?k:'${POR_DEFECTO.temaOscuro}';}}
h.setAttribute('data-tema',t);if(O.indexOf(t)>=0)h.classList.add('dark');
var a=L.getItem('prodo-acento');if(a&&a!=='lima')h.setAttribute('data-acento',a);
var x=L.getItem('${CLAVES.texto}');if(x&&x!=='normal')h.setAttribute('data-texto',x);
var n=L.getItem('${CLAVES.densidad}');if(n&&n!=='comoda')h.setAttribute('data-densidad',n);
if(L.getItem('${CLAVES.movimiento}')==='reducir')h.setAttribute('data-movimiento','reducido');
var f=L.getItem('${CLAVES.fuente}');if(f&&f!=='inter')h.setAttribute('data-fuente',f);
}catch(e){}})()`;
}
