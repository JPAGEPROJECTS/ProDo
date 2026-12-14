// Prueba de punta a punta del servidor MCP contra Supabase local (se salta si no está corriendo).
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL_SB = "http://127.0.0.1:54321";
const ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
process.env.SUPABASE_URL = URL_SB;
process.env.SUPABASE_ANON_KEY = ANON;

const disponible = await fetch(`${URL_SB}/auth/v1/health`, { headers: { apikey: ANON } })
  .then((r) => r.ok)
  .catch(() => false);

describe.skipIf(!disponible)("servidor MCP", () => {
  let http: HttpServer;
  let base: string;
  let token: string;

  beforeAll(async () => {
    const { manejar } = await import("../src/servidor");
    http = createServer((req, res) => void manejar(req, res));
    await new Promise<void>((ok) => http.listen(0, ok));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    const sb = createClient(URL_SB, ANON, { auth: { persistSession: false } });
    const { data } = await sb.auth.signInWithPassword({
      email: "ana@ejemplo.com",
      password: "prodo1234",
    });
    token = data.session!.access_token;
  });
  afterAll(() => http?.close());

  it("sin token responde 401 con la ubicación de los metadatos OAuth", async () => {
    const r = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("/.well-known/oauth-protected-resource");
    const meta = await (await fetch(`${base}/.well-known/oauth-protected-resource`)).json();
    expect(meta.authorization_servers[0]).toBe(`${URL_SB}/auth/v1`);
  });

  it("lista herramientas y crea una tarea marcada como creada por IA", async () => {
    const cliente = new Client({ name: "prueba", version: "1.0.0" });
    await cliente.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    const { tools } = await cliente.listTools();
    expect(tools.map((t) => t.name)).toContain("crear_tarea");

    const r = await cliente.callTool({
      name: "crear_tarea",
      arguments: { titulo: "Desde MCP", bloques: [{ tipo: "checkbox", contenido: "paso 1" }] },
    });
    const tarea = JSON.parse((r.content as { text: string }[])[0].text);
    expect(tarea.creada_por_ia).toBe(true);
    expect(tarea.bloques).toHaveLength(1);

    const error = await cliente.callTool({ name: "ver_tarea", arguments: { id: "no-es-uuid" } });
    expect(error.isError).toBe(true);

    await cliente.callTool({ name: "borrar_tarea", arguments: { id: tarea.id } });
    await cliente.close();
  });
});
