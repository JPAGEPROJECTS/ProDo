import { describe, expect, it } from "vitest";
import type { Bloque } from "../src/consultas";
import { aplicarPaso, diferencia, operaciones } from "../src/historial";
import { docANota, notaADoc, notaDeBloques, renglonesPegados, textoPlano } from "../src/nota";

const ida = (n: string) => docANota(notaADoc(n));

describe("nota", () => {
  it("conserva formatos, listas, títulos y separadores", () => {
    const n = "# Título\nhola **negrita** y *cursiva* ~~no~~ ++sub++ ==res==\n\n- uno\n  - dentro\n- dos\n1. a\n2. b\n---\nfin";
    expect(ida(n)).toBe(n);
  });
  it("combina negrita y cursiva sin confundirlas", () => {
    for (const n of ["***ambas***", "*a*\\|**b**", "**a *b* c**"]) expect(ida(n)).toBe(n);
  });
  it("respeta los signos sueltos del texto antiguo", () => {
    for (const t of ["2 * 3 * 4", "a == b", "C++ y C#", "C:\\temp", "- no es lista? *", "snake_case"]) {
      const doc = notaADoc(t);
      expect(textoPlano(docANota(doc))).toBe(textoPlano(t));
      expect(docANota(notaADoc(docANota(doc)))).toBe(docANota(doc));
    }
    expect(textoPlano("2 * 3 * 4")).toBe("2 * 3 * 4");
  });
  it("protege párrafos que parecen lista o título", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "1. texto" }] }] };
    expect(notaADoc(docANota(doc)).content![0]!.type).toBe("paragraph");
    expect(textoPlano(docANota(doc))).toBe("1. texto");
  });
  it("quita las marcas", () => {
    expect(textoPlano("# T\n**a** ==b==")).toBe("T\na b");
  });
  it("junta bloques antiguos y separa lo pegado", () => {
    expect(
      notaDeBloques([
        { tipo: "titulo", contenido: "T" },
        { tipo: "checkbox", contenido: "x" },
        { tipo: "texto", contenido: "y" },
      ]),
    ).toBe("# T\ny");
    expect(renglonesPegados("- uno\n\n2) dos\n[x] tres\n2026 cuatro")).toEqual(["uno", "dos", "tres", "2026 cuatro"]);
  });
});

const b = (id: string, extra: Partial<Bloque> = {}) =>
  ({ id, tipo: "checkbox", contenido: id, marcado: false, color: "ninguno", nivel: 0, posicion: 0, ...extra }) as Bloque;
const ids = (l: Bloque[]) => l.map((x) => x.id);

describe("historial", () => {
  const base = [b("a"), b("b"), b("c")].map((x, posicion) => ({ ...x, posicion }));
  const casos: Record<string, Bloque[]> = {
    agregar: [base[0]!, b("n"), base[1]!, base[2]!],
    "agregar al inicio": [b("n"), ...base],
    borrar: [base[0]!, base[2]!],
    "borrar el primero": [base[1]!, base[2]!],
    mover: [base[2]!, base[0]!, base[1]!],
    marcar: [base[0]!, { ...base[1]!, marcado: true }, base[2]!],
  };
  for (const [nombre, nuevo] of Object.entries(casos)) {
    it(`deshace y rehace: ${nombre}`, () => {
      const paso = diferencia(base, nuevo)!;
      const atras = aplicarPaso(nuevo, paso, "antes");
      expect(ids(atras)).toEqual(ids(base));
      expect(atras.map((x) => x.marcado)).toEqual(base.map((x) => x.marcado));
      expect(ids(aplicarPaso(atras, paso, "despues"))).toEqual(ids(nuevo));
    });
  }
  it("no toca lo que cambió otra persona", () => {
    const paso = diferencia(base, [{ ...base[0]!, marcado: true }, base[1]!, base[2]!])!;
    const remoto = [{ ...base[0]!, marcado: true, contenido: "otro" }, base[1]!, b("z")];
    const r = aplicarPaso(remoto, paso, "antes");
    expect(ids(r)).toEqual(["a", "b", "z"]);
    expect(r[0]).toMatchObject({ marcado: false, contenido: "otro" });
  });
  it("genera las acciones mínimas", () => {
    expect(operaciones("t", base, base)).toEqual([]);
    expect(operaciones("t", base, casos.agregar!).map((o) => o.nombre)).toEqual(["agregar_bloques"]);
    expect(operaciones("t", base, casos.borrar!).map((o) => o.nombre)).toEqual(["borrar_bloque"]);
    expect(operaciones("t", base, casos["agregar al inicio"]!).map((o) => o.nombre)).toEqual([
      "agregar_bloques",
      "reordenar_bloques",
    ]);
  });
});
