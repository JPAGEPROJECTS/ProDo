// Servidor MCP remoto (Streamable HTTP, sin estado) protegido con OAuth.
// El proveedor OAuth es Supabase Auth (servidor OAuth 2.1 con registro dinámico de clientes).
// Cada petición trae el access token del usuario; con él se crea un cliente de Supabase y RLS aplica los permisos.
import type { IncomingMessage, ServerResponse } from "node:http";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createClient } from "@supabase/supabase-js";
import {
  ejecutarAccion,
  herramientasMcp,
  INSTRUCCIONES_IA,
  ESQUEMA,
  type Contexto,
  type Database,
} from "@prodo/core";

const env = () => ({
  supabaseUrl: (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(
    /\/$/,
    "",
  ),
  anon: process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  publica: (process.env.MCP_URL_PUBLICA ?? "").replace(/\/$/, ""),
});

function urlPublica(req: IncomingMessage) {
  const fija = env().publica;
  if (fija) return fija;
  const proto = (req.headers["x-forwarded-proto"] as string) ?? "http";
  return `${proto}://${req.headers["x-forwarded-host"] ?? req.headers.host}`;
}

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

function json(
  res: ServerResponse,
  estado: number,
  cuerpo: unknown,
  extra: Record<string, string> = {},
) {
  res.writeHead(estado, { "Content-Type": "application/json", ...CORS, ...extra });
  res.end(JSON.stringify(cuerpo));
}

/** Metadatos del recurso protegido (RFC 9728): le dicen a Claude dónde iniciar sesión. */
export function metadatosRecurso(base: string) {
  return {
    resource: `${base}/mcp`,
    authorization_servers: [`${env().supabaseUrl}/auth/v1`],
    bearer_methods_supported: ["header"],
    scopes_supported: ["openid", "email", "profile"],
    resource_name: "ProDo",
  };
}

async function contexto(token: string): Promise<Contexto | null> {
  const { supabaseUrl, anon } = env();
  const supabase = createClient<Database, typeof ESQUEMA>(supabaseUrl, anon, {
    db: { schema: ESQUEMA },
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return { supabase, usuarioId: data.user.id, origen: "ia" };
}

export function crearServidorMcp(ctx: Contexto) {
  const servidor = new Server(
    { name: "prodo", version: "0.1.0" },
    { capabilities: { tools: {} }, instructions: INSTRUCCIONES_IA },
  );
  servidor.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: herramientasMcp() }));
  servidor.setRequestHandler(CallToolRequestSchema, async (req) => {
    try {
      const resultado = await ejecutarAccion(req.params.name, req.params.arguments ?? {}, ctx);
      return { content: [{ type: "text", text: JSON.stringify(resultado, null, 2) }] };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: (e as Error).message }] };
    }
  });
  return servidor;
}

async function leerCuerpo(req: IncomingMessage): Promise<unknown> {
  const ya = (req as IncomingMessage & { body?: unknown }).body; // Vercel ya lo parsea
  if (ya !== undefined) return typeof ya === "string" ? JSON.parse(ya) : ya;
  const partes: Buffer[] = [];
  for await (const p of req) partes.push(p as Buffer);
  const texto = Buffer.concat(partes).toString("utf8");
  return texto ? JSON.parse(texto) : undefined;
}

export async function manejar(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://x");
  const ruta = url.pathname.replace(/\/$/, "") || "/";
  const base = urlPublica(req);

  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS);
    return res.end();
  }

  if (ruta.startsWith("/.well-known/oauth-protected-resource")) {
    return json(res, 200, metadatosRecurso(base));
  }
  // Algunos clientes buscan los metadatos del servidor de autorización aquí: se reenvían los de Supabase
  if (
    ruta.startsWith("/.well-known/oauth-authorization-server") ||
    ruta.startsWith("/.well-known/openid-configuration")
  ) {
    const sb = env().supabaseUrl;
    // RFC 8414 (con ruta) y la ruta clásica de GoTrue; se usa la primera que responda
    for (const u of [
      `${sb}/.well-known/oauth-authorization-server/auth/v1`,
      `${sb}/auth/v1/.well-known/oauth-authorization-server`,
    ]) {
      const r = await fetch(u).catch(() => null);
      if (r?.ok) return json(res, 200, await r.json());
    }
    return json(res, 502, { error: "No pude leer los metadatos OAuth de Supabase" });
  }

  if (ruta === "/" && req.method === "GET") {
    return json(res, 200, { nombre: "ProDo MCP", mcp: `${base}/mcp` });
  }

  if (ruta !== "/mcp") return json(res, 404, { error: "No encontrado" });

  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const ctx = token ? await contexto(token) : null;
  if (!ctx) {
    return json(
      res,
      401,
      {
        error: "invalid_token",
        error_description: "Inicia sesión en ProDo para usar estas herramientas.",
      },
      {
        "WWW-Authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"`,
      },
    );
  }

  if (req.method !== "POST") {
    // Modo sin estado: no hay flujo SSE de servidor a cliente ni sesiones que borrar
    return json(res, 405, {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Método no permitido" },
      id: null,
    });
  }

  const servidor = crearServidorMcp(ctx);
  const transporte = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    transporte.close();
    servidor.close();
  });
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  await servidor.connect(transporte);
  await transporte.handleRequest(req, res, await leerCuerpo(req));
}
