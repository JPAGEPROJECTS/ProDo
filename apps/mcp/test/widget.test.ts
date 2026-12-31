// resumen_widget de punta a punta sin base: cliente del SDK -> manejarPeticion -> Supabase simulado.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { manejarPeticion } from "../src/nucleo";

const SB = "http://supabase.prueba";
const YO = "11111111-0000-4000-8000-000000000001";
const LILI = "11111111-0000-4000-8000-000000000002";

const datos = (id: string, acento: string) => ({
  perfiles: [
    {
      zona_horaria: "America/Panama",
      apariencia: { tema: "sistema", tema_claro: "papel", tema_oscuro: "bosque", acento },
    },
  ],
  grupos: [],
  tareas: [
    { id, titulo: `Tarea de ${acento}`, color: "ninguno", grupo_id: null, completada: false,
      fecha_limite: null, fijada: false, posicion: 0, creado_en: "2026-01-01" },
  ],
  mi_dia: [{ tarea_id: id }],
});

let vinculadas = false;

async function supabaseFalso(entrada: RequestInfo | URL, init?: RequestInit) {
  const req = new Request(entrada, init);
  const url = new URL(req.url);
  if (url.origin !== SB) throw new Error(`Petición inesperada: ${req.url}`);
  const json = (v: unknown) => Response.json(v);
  if (url.pathname === "/auth/v1/user") return json({ id: YO, aud: "authenticated" });
  const enLili = req.headers.get("x-prodo-actuacion") === "act-1";
  const ruta = url.pathname.replace("/rest/v1/", "");
  if (ruta === "rpc/cuentas_mcp")
    return json([{ alias: "Yo", propia: true }, ...(vinculadas ? [{ alias: "Lili", propia: false }] : [])]);
  if (ruta === "rpc/abrir_actuacion") return json("act-1");
  if (ruta === "rpc/uid") return json(enLili ? LILI : YO);
  const tablas = enLili ? datos("de-lili", "coral") : datos("mia", "lima");
  const filas = tablas[ruta as keyof typeof tablas];
  if (!filas) throw new Error(`Ruta sin simular: ${ruta}`);
  return json(req.headers.get("accept")?.includes("pgrst.object") ? filas[0] : filas);
}

describe("resumen_widget por el MCP", () => {
  const cliente = new Client({ name: "prueba", version: "1.0.0" });

  beforeAll(async () => {
    process.env.SUPABASE_URL = SB;
    process.env.SUPABASE_ANON_KEY = "anon";
    vi.stubGlobal("fetch", supabaseFalso);
    await cliente.connect(
      new StreamableHTTPClientTransport(new URL("http://mcp.prueba/mcp"), {
        requestInit: { headers: { Authorization: "Bearer token" } },
        fetch: (u, i) => manejarPeticion(new Request(u, i)),
      }),
    );
  });
  afterAll(async () => {
    await cliente.close();
    vi.unstubAllGlobals();
  });

  const llamar = async (args: Record<string, unknown> = {}) => {
    const r = (await cliente.callTool({ name: "resumen_widget", arguments: args })) as CallToolResult;
    const texto = (r.content[0] as { text: string }).text;
    return { ...r, texto };
  };

  it("sale en tools/list como lectura", async () => {
    const { tools } = await cliente.listTools();
    expect(tools.find((t) => t.name === "resumen_widget")?.annotations?.readOnlyHint).toBe(true);
  });

  it("sin cuenta: structuredContent igual al texto", async () => {
    const r = await llamar();
    expect(r.isError, r.texto).toBeFalsy();
    expect(r.structuredContent).toEqual(JSON.parse(r.texto));
    expect(r.structuredContent).toMatchObject({ version: 1, hoy: ["mia"], apariencia: { acento: "lima" } });
  });

  it("con cuenta vinculada: envuelve { cuenta, resultado } con los datos de esa cuenta", async () => {
    vinculadas = true;
    const r = await llamar({ cuenta: "Lili" });
    expect(r.isError, r.texto).toBeFalsy();
    expect(r.structuredContent).toEqual(JSON.parse(r.texto));
    expect(r.structuredContent).toMatchObject({
      cuenta: "Lili",
      resultado: { hoy: ["de-lili"], apariencia: { acento: "coral" } },
    });
  });

  it("con vínculos y sin cuenta: error sin structuredContent", async () => {
    vinculadas = true;
    const r = await llamar();
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
    expect(r.texto).toMatch(/falta indicar la cuenta/);
  });
});
