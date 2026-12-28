// Formato de la nota de una tarea: texto con marcas tipo markdown, guardado en `bloques.contenido`.
// Cada renglón es un párrafo. Marcas: **negrita**, *cursiva*, ~~tachado~~, ++subrayado++, ==resaltado==.
// Renglones: "# " título, "- " viñeta, "1. " numeración, "---" separador. "\x" es el carácter x literal
// y "\|" no escribe nada (separa dos marcas seguidas).

import type { Bloque } from "./consultas";
import { nuevoId } from "./utiles";

export interface NodoNota {
  type: string;
  attrs?: Record<string, unknown>;
  content?: NodoNota[];
  marks?: { type: string }[];
  text?: string;
}

const MARCAS = [
  ["**", "bold"],
  ["~~", "strike"],
  ["++", "underline"],
  ["==", "highlight"],
  ["*", "italic"],
] as const;

const ESCAPABLES = "\\*~+=|#-.";

type Ficha = { texto: string } | { marca: string; literal: string };

function fichas(linea: string): Ficha[] {
  const r: Ficha[] = [];
  let i = 0;
  while (i < linea.length) {
    const c = linea[i]!;
    if (c === "\\" && i + 1 < linea.length && ESCAPABLES.includes(linea[i + 1]!)) {
      if (linea[i + 1] !== "|") r.push({ texto: linea[i + 1]! });
      i += 2;
      continue;
    }
    const m = MARCAS.find(([d]) => linea.startsWith(d, i));
    if (m) {
      r.push({ marca: m[1], literal: m[0] });
      i += m[0].length;
    } else {
      r.push({ texto: c });
      i++;
    }
  }
  return r;
}

/** Texto de un renglón → trozos con sus marcas. Una marca sin pareja se queda como texto. */
function enLinea(linea: string): NodoNota[] {
  const f = fichas(linea);
  const activas = new Set<string>();
  const nodos: NodoNota[] = [];
  let ultima = "";
  const escribir = (t: string) => {
    const marks = [...activas].sort().map((type) => ({ type }));
    const clave = marks.map((m) => m.type).join();
    const previo = nodos.at(-1);
    if (previo && clave === ultima) previo.text += t;
    else nodos.push({ type: "text", text: t, ...(marks.length ? { marks } : {}) });
    ultima = clave;
  };
  f.forEach((x, i) => {
    if ("texto" in x) return escribir(x.texto);
    if (activas.has(x.marca)) return void activas.delete(x.marca);
    const sig = f[i + 1];
    const pegada = sig && !("texto" in sig && /\s/.test(sig.texto));
    const cierra = f.slice(i + 2).some((y) => "marca" in y && y.marca === x.marca);
    if (pegada && cierra) activas.add(x.marca);
    else escribir(x.literal);
  });
  return nodos;
}

const RE_LISTA = /^((?: {2})*)(-|•|\d+\.) (.*)$/;
const parrafo = (t: string): NodoNota => {
  const content = enLinea(t);
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
};

/** Nota guardada → documento del editor. */
export function notaADoc(nota: string): NodoNota {
  const raiz: NodoNota[] = [];
  // Listas abiertas, una por nivel de sangría
  let pila: NodoNota[] = [];
  for (const linea of nota.replace(/\r\n?/g, "\n").split("\n")) {
    const l = RE_LISTA.exec(linea);
    if (l) {
      const tipo = l[2] === "-" || l[2] === "•" ? "bulletList" : "orderedList";
      const nivel = Math.min(l[1]!.length / 2, pila.length);
      pila = pila.slice(0, nivel + 1);
      let lista = pila[nivel];
      if (!lista || lista.type !== tipo) {
        lista = { type: tipo, content: [] };
        const padre = nivel > 0 ? pila[nivel - 1]!.content!.at(-1)!.content! : raiz;
        padre.push(lista);
        pila[nivel] = lista;
      }
      lista.content!.push({ type: "listItem", content: [parrafo(l[3]!)] });
      continue;
    }
    pila = [];
    const h = /^#{1,3} (.*)$/.exec(linea);
    if (h) raiz.push({ type: "heading", attrs: { level: 2 }, content: enLinea(h[1]!) });
    else if (linea === "---") raiz.push({ type: "horizontalRule" });
    else raiz.push(parrafo(linea));
  }
  return { type: "doc", content: raiz };
}

function escapar(t: string) {
  return t
    .replace(/[\\*]/g, "\\$&")
    .replace(/([~+=])(?=\1)|(?<=([~+=]))\2/g, (c) => "\\" + c);
}

function renglon(nodos: NodoNota[] = []): string[] {
  const lineas: string[] = [];
  let actual = "";
  // Espacio pendiente: se escribe después de cerrar las marcas que no siguen
  let espacio = "";
  const abiertas: string[] = [];
  let recienCerrada = "";
  const signo = (tipo: string) => MARCAS.find((m) => m[1] === tipo)?.[0] ?? "";
  const cerrarHasta = (n: number) => {
    while (abiertas.length > n) {
      recienCerrada = signo(abiertas.pop()!);
      actual += recienCerrada;
    }
  };
  for (const n of nodos) {
    if (n.type === "hardBreak") {
      cerrarHasta(0);
      lineas.push(actual + espacio);
      actual = "";
      espacio = "";
      recienCerrada = "";
      continue;
    }
    const texto = n.text ?? "";
    // Los espacios de los bordes van fuera de las marcas
    const [, antes, medio, despues] = /^(\s*)([\s\S]*?)(\s*)$/.exec(texto)!;
    if (!medio) {
      espacio += texto;
      continue;
    }
    const marcas = (n.marks ?? []).map((m) => m.type).filter(signo);
    let comunes = 0;
    while (comunes < abiertas.length && marcas.includes(abiertas[comunes]!)) comunes++;
    cerrarHasta(comunes);
    if (espacio + antes) {
      actual += espacio + antes;
      recienCerrada = "";
    }
    for (const tipo of marcas.filter((m) => !abiertas.includes(m))) {
      const s = signo(tipo);
      if (recienCerrada && s[0] === recienCerrada[0]) actual += "\\|";
      recienCerrada = "";
      actual += s;
      abiertas.push(tipo);
    }
    actual += escapar(medio);
    recienCerrada = "";
    espacio = despues!;
  }
  cerrarHasta(0);
  lineas.push(actual + espacio);
  return lineas;
}

/** Un párrafo que empieza como lista, título o separador se protege para que siga siendo texto. */
function proteger(l: string) {
  return l.replace(/^((?: {2})*)(- |• |#{1,3} |---$)/, "$1\\$2").replace(/^((?: {2})*\d+)(\. )/, "$1\\$2");
}

function escribirNodos(nodos: NodoNota[]): string[] {
  const salida: string[] = [];
  const lista = (l: NodoNota, nivel: number) => {
    l.content?.forEach((item, i) => {
      const marca = l.type === "bulletList" ? "-" : `${i + 1}.`;
      let primero = true;
      for (const hijo of item.content ?? []) {
        if (hijo.type === "bulletList" || hijo.type === "orderedList") lista(hijo, nivel + 1);
        else
          for (const t of renglon(hijo.content)) {
            salida.push("  ".repeat(nivel) + (primero ? `${marca} ` : "  ") + t);
            primero = false;
          }
      }
    });
  };
  for (const n of nodos) {
    if (n.type === "bulletList" || n.type === "orderedList") lista(n, 0);
    else if (n.type === "horizontalRule") salida.push("---");
    else if (n.type === "heading") salida.push("# " + renglon(n.content).join(" "));
    else salida.push(...renglon(n.content).map(proteger));
  }
  return salida;
}

/** Documento del editor → nota guardada. */
export function docANota(doc: NodoNota): string {
  return escribirNodos(doc.content ?? []).join("\n").replace(/\n+$/, "");
}

type BloqueDoc = Pick<Bloque, "id" | "tipo" | "contenido" | "marcado" | "color" | "nivel">;

const textoDeBloque = (b: BloqueDoc) =>
  b.tipo === "separador" ? "---" : b.tipo === "titulo" && b.contenido ? `# ${b.contenido}` : b.contenido;

/** Bloques de una tarea → un solo documento, con las casillas en su sitio. */
export function bloquesADoc(bloques: BloqueDoc[]): NodoNota {
  const content: NodoNota[] = [];
  let texto: string[] = [];
  const volcar = () => {
    if (texto.length) content.push(...notaADoc(texto.join("\n")).content!);
    texto = [];
  };
  for (const b of bloques) {
    if (b.tipo !== "checkbox") {
      texto.push(textoDeBloque(b));
      continue;
    }
    volcar();
    // Los saltos de renglón dentro de una casilla se conservan
    const partes = b.contenido.split("\n").flatMap((l, i) => {
      const nodos = enLinea(l);
      return i ? [{ type: "hardBreak" }, ...nodos] : nodos;
    });
    const item: NodoNota = {
      type: "taskItem",
      attrs: { id: b.id, checked: b.marcado, color: b.color, nivel: b.nivel },
      content: [partes.length ? { type: "paragraph", content: partes } : { type: "paragraph" }],
    };
    const ultimo = content.at(-1);
    if (ultimo?.type === "taskList") ultimo.content!.push(item);
    else content.push({ type: "taskList", content: [item] });
  }
  volcar();
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

/**
 * Documento del editor → bloques: cada casilla es un bloque y cada tramo de texto entre casillas, otro.
 * Conserva los ids (y los demás datos) de los bloques previos.
 */
export function docABloques(doc: NodoNota, previos: Bloque[], tareaId: string): Bloque[] {
  const porId = new Map(previos.map((b) => [b.id, b]));
  // El texto se reconoce por la casilla que tiene delante
  const textos = new Map<string, Bloque>();
  let delante = "";
  for (const b of previos) {
    if (b.tipo === "checkbox") delante = b.id;
    else if (!textos.has(delante)) textos.set(delante, b);
  }
  const salida: Bloque[] = [];
  const base = (id: string): Bloque =>
    porId.get(id) ?? {
      id,
      tarea_id: tareaId,
      tipo: "texto",
      contenido: "",
      marcado: false,
      color: "ninguno",
      nivel: 0,
      posicion: 0,
      creado_en: new Date().toISOString(),
    };
  let tramo: NodoNota[] = [];
  delante = "";
  const volcar = (final: boolean) => {
    if (!tramo.length) return;
    let contenido = escribirNodos(tramo).join("\n");
    tramo = [];
    if (final) {
      // Los renglones vacíos del final no se guardan
      contenido = contenido.replace(/\n+$/, "");
      if (!contenido) return;
    }
    const previo = textos.get(delante);
    salida.push({
      ...base(previo?.id ?? nuevoId()),
      tipo: "texto",
      contenido,
      marcado: false,
      color: "ninguno",
      nivel: 0,
    });
  };
  for (const n of doc.content ?? []) {
    if (n.type !== "taskList") {
      tramo.push(n);
      continue;
    }
    for (const item of n.content ?? []) {
      volcar(false);
      const a = item.attrs ?? {};
      const id = (a.id as string) || nuevoId();
      salida.push({
        ...base(id),
        tipo: "checkbox",
        contenido: (item.content ?? []).flatMap((p) => renglon(p.content)).join("\n"),
        marcado: Boolean(a.checked),
        color: (a.color as Bloque["color"]) ?? "ninguno",
        nivel: Number(a.nivel) || 0,
      });
      delante = id;
    }
  }
  volcar(true);
  return salida.map((b, posicion) => ({ ...b, posicion }));
}

/** La nota sin marcas, para widgets, casillas y vistas de solo texto. */
export function textoPlano(nota: string): string {
  const de = (n: NodoNota): string => n.text ?? (n.content ?? []).map(de).join("");
  return nota
    .split("\n")
    .map((l) => {
      if (l === "---") return "";
      const lista = RE_LISTA.exec(l);
      if (lista) return `${lista[1]}${lista[2]} ${enLinea(lista[3]!).map(de).join("")}`;
      return enLinea(l.replace(/^#{1,3} /, "")).map(de).join("");
    })
    .join("\n");
}

/** Texto pegado → un elemento por renglón, sin viñetas ni casillas escritas. */
export function renglonesPegados(texto: string): string[] {
  return texto
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:(?:[-*•]|\d+[.)])\s+)?(?:\[[ xX]?\]\s*|[☐☑✓✔]\s*)?/, "").trim())
    .filter(Boolean);
}
