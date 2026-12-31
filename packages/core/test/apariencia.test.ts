import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  APARIENCIA_POR_DEFECTO,
  IDS_ACENTOS,
  IDS_TEMAS,
  actualizarPerfil,
  leerApariencia,
} from "../src/consultas";
import type { ClienteSupabase } from "../src/definicion";

const web = (archivo: string, lista: string) => {
  const texto = readFileSync(new URL(`../../../apps/web/src/lib/${archivo}`, import.meta.url), "utf8");
  const bloque = texto.split(`export const ${lista} = [`)[1]!.split("] as const")[0]!;
  return [...bloque.matchAll(/id: "([^"]+)"/g)].map((m) => m[1]);
};

/** Cliente mínimo: cada update o select responde lo siguiente de la lista y queda anotado. */
function falso(respuestas: { data?: unknown; error?: unknown }[]) {
  const escrito: unknown[] = [];
  const consulta = {
    update: (v: unknown) => (escrito.push(v), consulta),
    select: () => consulta,
    eq: () => consulta,
    single: async () => ({ data: null, error: null, ...respuestas.shift() }),
  };
  return { escrito, sb: { from: () => consulta } as unknown as ClienteSupabase };
}

const apariencia = { ...APARIENCIA_POR_DEFECTO, acento: "coral" as const };
const sinColumna = { error: { code: "PGRST204", message: "apariencia" } };

describe("apariencia en el perfil", () => {
  it("los ids son los de la web", () => {
    expect([...IDS_TEMAS]).toEqual(web("apariencia.ts", "TEMAS"));
    expect([...IDS_ACENTOS]).toEqual(web("acento.ts", "ACENTOS"));
  });

  it("lee campo a campo con valores por defecto", () => {
    expect(leerApariencia(null)).toEqual(APARIENCIA_POR_DEFECTO);
    expect(leerApariencia({ tema: "bosque", acento: "no-existe" })).toEqual({
      ...APARIENCIA_POR_DEFECTO,
      tema: "bosque",
    });
  });

  it("sin la columna guarda lo demás y, si no queda nada, no falla", async () => {
    const a = falso([sinColumna, { data: { id: "u" } }]);
    await actualizarPerfil(a.sb, "u", { nombre: "Ana", apariencia });
    expect(a.escrito).toEqual([{ nombre: "Ana", apariencia }, { nombre: "Ana" }]);

    const b = falso([sinColumna, { data: { id: "u" } }]);
    await expect(actualizarPerfil(b.sb, "u", { apariencia })).resolves.toEqual({ id: "u" });
    expect(b.escrito).toHaveLength(1);
  });

  it("rechaza ids desconocidos antes de escribir", async () => {
    const a = falso([]);
    await expect(
      actualizarPerfil(a.sb, "u", { apariencia: { ...apariencia, acento: "x" as never } }),
    ).rejects.toThrow();
    expect(a.escrito).toEqual([]);
  });
});
