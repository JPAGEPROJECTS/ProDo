// Búsqueda local (sin red): sin mayúsculas ni tildes, todas las palabras deben aparecer.
import { normalizarMismoLargo } from "./lenguajeNatural";

export type Tramo = [inicio: number, fin: number];

export interface Coincidencia {
  /** Mayor = mejor: empieza igual > inicio de palabra > en medio. */
  puntaje: number;
  tramos: Tramo[];
}

/** null si alguna palabra de la consulta no está en el texto. */
export function coincidir(texto: string, consulta: string): Coincidencia | null {
  const palabras = normalizarMismoLargo(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return { puntaje: 0, tramos: [] };
  const norm = normalizarMismoLargo(texto);
  const tramos: Tramo[] = [];
  let puntaje = 0;
  for (const p of palabras) {
    // Preferir la aparición al inicio de una palabra
    const inicioPalabra = new RegExp(`(?:^|[^\\p{L}\\d])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").exec(norm);
    let i: number;
    if (inicioPalabra) {
      i = inicioPalabra.index + (inicioPalabra[0].length - p.length);
      puntaje += i === 0 ? 3 : 2;
    } else {
      i = norm.indexOf(p);
      if (i < 0) return null;
      puntaje += 1;
    }
    tramos.push([i, i + p.length]);
  }
  // Los títulos cortos que coinciden pesan un poco más
  puntaje += Math.max(0, 1 - norm.length / 200);
  return { puntaje, tramos: unirTramos(tramos) };
}

function unirTramos(t: Tramo[]): Tramo[] {
  const o = [...t].sort((a, b) => a[0] - b[0]);
  const r: Tramo[] = [];
  for (const x of o) {
    const u = r[r.length - 1];
    if (u && x[0] <= u[1]) u[1] = Math.max(u[1], x[1]);
    else r.push([x[0], x[1]]);
  }
  return r;
}

/** Parte el texto en trozos marcados / sin marcar para resaltar. */
export function trozos(texto: string, tramos: Tramo[]) {
  const r: { t: string; marca: boolean }[] = [];
  let i = 0;
  for (const [a, b] of tramos) {
    if (a > i) r.push({ t: texto.slice(i, a), marca: false });
    r.push({ t: texto.slice(a, b), marca: true });
    i = b;
  }
  if (i < texto.length) r.push({ t: texto.slice(i), marca: false });
  return r;
}
