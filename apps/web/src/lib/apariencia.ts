// Apariencia: tema, tamaño de texto, densidad, movimiento y tipografía.
// Todo se guarda en el equipo (localStorage, prefijo prodo-) y se aplica como atributos sobre <html>:
//   data-tema, clase .dark (variante dark de Tailwind), data-texto, data-densidad, data-movimiento, data-fuente.
// Los valores de cada tema están en globals.css ([data-tema="…"]).
// Este archivo no toca el DOM al importarse: layout.tsx (servidor) lo usa para el script sin parpadeo.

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
}

export const CLAVES = {
  tema: "prodo-tema",
  temaClaro: "prodo-tema-claro",
  temaOscuro: "prodo-tema-oscuro",
  texto: "prodo-texto",
  densidad: "prodo-densidad",
  movimiento: "prodo-movimiento",
  fuente: "prodo-fuente",
} as const;

export const POR_DEFECTO: Apariencia = {
  tema: "oscuro",
  temaClaro: "claro",
  temaOscuro: "oscuro",
  texto: "normal",
  densidad: "comoda",
  reducirMovimiento: false,
  fuente: "inter",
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
  return {
    tema: t === "sistema" || esTema(t) ? (t as ModoTema) : POR_DEFECTO.tema,
    temaClaro: esTema(claro) && !temaOscuro(claro) ? claro : POR_DEFECTO.temaClaro,
    temaOscuro: esTema(oscuro) && temaOscuro(oscuro) ? oscuro : POR_DEFECTO.temaOscuro,
    texto: de(TAMANOS_TEXTO, ls.getItem(CLAVES.texto), POR_DEFECTO.texto),
    densidad: de(DENSIDADES, ls.getItem(CLAVES.densidad), POR_DEFECTO.densidad),
    reducirMovimiento: ls.getItem(CLAVES.movimiento) === "reducir",
    fuente: de(FUENTES, ls.getItem(CLAVES.fuente), POR_DEFECTO.fuente),
  };
}

/** El tema que se ve ahora (resuelve "sistema"). */
export function temaEfectivo(a: Pick<Apariencia, "tema" | "temaClaro" | "temaOscuro">): IdTema {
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
h.setAttribute('data-tema',t);if(O.indexOf(t)>=0)h.classList.add('dark');
var a=L.getItem('prodo-acento');if(a&&a!=='lima')h.setAttribute('data-acento',a);
var x=L.getItem('${CLAVES.texto}');if(x&&x!=='normal')h.setAttribute('data-texto',x);
var n=L.getItem('${CLAVES.densidad}');if(n&&n!=='comoda')h.setAttribute('data-densidad',n);
if(L.getItem('${CLAVES.movimiento}')==='reducir')h.setAttribute('data-movimiento','reducido');
var f=L.getItem('${CLAVES.fuente}');if(f&&f!=='inter')h.setAttribute('data-fuente',f);
}catch(e){}})()`;
}
