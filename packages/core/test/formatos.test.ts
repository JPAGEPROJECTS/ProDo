import { describe, expect, it } from "vitest";
import {
  ACCIONES,
  COLORES,
  ejecutarAccion,
  functionDeclarationsGemini,
  herramientasMcp,
  type Contexto,
} from "../src";

const NOMBRES_MINIMOS = [
  "listar_grupos",
  "crear_grupo",
  "editar_grupo",
  "archivar_grupo",
  "buscar_tareas",
  "ver_tarea",
  "crear_tarea",
  "editar_tarea",
  "completar_tarea",
  "borrar_tarea",
  "mover_tarea",
  "agregar_bloques",
  "editar_bloque",
  "marcar_checkbox",
  "reordenar_bloques",
  "borrar_bloque",
  "asignar_tarea",
  "compartir",
  "dejar_de_compartir",
  "etiquetar_tarea",
  "quitar_etiqueta",
];

describe("registro de acciones", () => {
  it("incluye todas las acciones mínimas, sin nombres repetidos", () => {
    const nombres = ACCIONES.map((a) => a.nombre);
    for (const n of NOMBRES_MINIMOS) expect(nombres).toContain(n);
    expect(new Set(nombres).size).toBe(nombres.length);
  });

  it("MCP y Gemini salen de la misma definición", () => {
    // listar_cuentas y el parámetro cuenta son solo del MCP
    const soloMcp = ["listar_cuentas", ...ACCIONES.filter((a) => a.soloMcp).map((a) => a.nombre)];
    const mcp = herramientasMcp().filter((t) => !soloMcp.includes(t.name));
    const gem = functionDeclarationsGemini();
    expect(mcp.map((t) => t.name)).toEqual(gem.map((f) => f.name));
    mcp.forEach((t, i) => {
      expect(t.description.startsWith(gem[i].description)).toBe(true);
      expect(t.inputSchema.properties).toHaveProperty("cuenta");
      expect(gem[i].parametersJsonSchema.properties ?? {}).not.toHaveProperty("cuenta");
      expect(t.inputSchema.type).toBe("object");
      expect(t.inputSchema).not.toHaveProperty("$schema");
    });
  });

  it("los colores del esquema son los del enum de la base", () => {
    const crear = herramientasMcp().find((t) => t.name === "crear_tarea")!;
    const props = crear.inputSchema.properties as Record<string, { enum?: string[] }>;
    expect(props.color.enum).toEqual([...COLORES]);
  });

  it("las acciones destructivas piden confirmación", () => {
    for (const n of ["borrar_tarea", "borrar_grupo", "dejar_de_compartir"]) {
      const t = herramientasMcp().find((x) => x.name === n)!;
      expect(t.description.toLowerCase()).toContain("confirma");
      expect(t.annotations.destructiveHint).toBe(true);
    }
  });

  it("valida la entrada con Zod antes de tocar la base", async () => {
    const ctx = { supabase: {} as never, usuarioId: "x", origen: "ia" } as Contexto;
    await expect(ejecutarAccion("crear_tarea", { titulo: "" }, ctx)).rejects.toThrow(/inválidos/);
    await expect(
      ejecutarAccion("crear_tarea", { titulo: "a", color: "fucsia" }, ctx),
    ).rejects.toThrow(/inválidos/);
    await expect(ejecutarAccion("no_existe", {}, ctx)).rejects.toThrow(/No existe/);
  });
});
