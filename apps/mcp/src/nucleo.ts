// Servidor MCP remoto (Streamable HTTP, sin estado) protegido con OAuth, con Request/Response estándar.
// Lo usan la ruta /mcp de la web en Vercel y el servidor Node local (src/local.ts).
// El proveedor OAuth es Supabase Auth (servidor OAuth 2.1 con registro dinámico de clientes).
// Cada petición trae el access token del usuario; con él se crea un cliente de Supabase y RLS aplica los permisos.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createClient } from "@supabase/supabase-js";
import {
  ESQUEMA,
  ejecutarEnCuenta,
  herramientasMcp,
  INSTRUCCIONES_MCP,
  type Contexto,
  type Database,
} from "@prodo/core";

const env = () => ({
  supabaseUrl: (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, ""),
  anon: process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  publica: (process.env.MCP_URL_PUBLICA ?? "").replace(/\/$/, ""),
});

export const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

function json(estado: number, cuerpo: unknown, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json", ...CORS, ...extra },
  });
}

/** URL pública del sitio (de MCP_URL_PUBLICA o de los headers del proxy). */
export function urlBase(req: Request) {
  const fija = env().publica;
  if (fija) return fija;
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
  return `${proto}://${host}`;
}

/**
 * Rutas válidas del MCP: /mcp y /mcp/<alias>. El alias (por ejemplo /mcp/lili) no cambia nada
 * del servidor: solo da otra URL para agregar un segundo conector en Claude con otra cuenta de ProDo.
 */
const RUTA_MCP = /^\/mcp(\/[a-z0-9-]{1,30})?$/i;

/** Metadatos del recurso protegido (RFC 9728): le dicen a Claude dónde iniciar sesión. */
export function metadatosRecurso(base: string, rutaRecurso = "/mcp") {
  return {
    resource: `${base}${rutaRecurso}`,
    authorization_servers: [`${env().supabaseUrl}/auth/v1`],
    bearer_methods_supported: ["header"],
    scopes_supported: ["openid", "email", "profile"],
    resource_name: "ProDo",
  };
}

/** Cliente nuevo con el token del usuario; uno por petición (o por actuación en otra cuenta). */
function crearCliente(token: string, actuacion?: string) {
  const { supabaseUrl, anon } = env();
  return createClient<Database, typeof ESQUEMA>(supabaseUrl, anon, {
    db: { schema: ESQUEMA },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
        ...(actuacion ? { "x-prodo-actuacion": actuacion } : {}),
      },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function contexto(token: string): Promise<Contexto | null> {
  const supabase = crearCliente(token);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return { supabase, usuarioId: data.user.id, origen: "ia" };
}

export function crearServidorMcp(ctx: Contexto, token: string) {
  const servidor = new Server(
    { name: "prodo", version: "0.1.0" },
    { capabilities: { tools: {} }, instructions: INSTRUCCIONES_MCP },
  );
  servidor.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: herramientasMcp() }));
  servidor.setRequestHandler(CallToolRequestSchema, async (req) => {
    try {
      const { cuenta, resultado } = await ejecutarEnCuenta(
        req.params.name,
        req.params.arguments ?? {},
        ctx,
        (actuacion) => crearCliente(token, actuacion),
      );
      // Sin cuentas vinculadas la respuesta es la de siempre
      const salida = cuenta === undefined ? resultado : { cuenta, resultado };
      return {
        content: [{ type: "text", text: JSON.stringify(salida ?? null, null, 2) }],
        // Solo en el resumen del widget: siempre es un objeto y así no se duplica el resto de respuestas
        ...(req.params.name === "resumen_widget"
          ? { structuredContent: salida as Record<string, unknown> }
          : {}),
      };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: (e as Error).message }] };
    }
  });
  return servidor;
}

/** Metadatos del servidor de autorización: se reenvían los de Supabase. */
export async function metadatosAutorizacion() {
  const sb = env().supabaseUrl;
  // RFC 8414 (con ruta) y la ruta clásica de GoTrue; se usa la primera que responda
  for (const u of [
    `${sb}/.well-known/oauth-authorization-server/auth/v1`,
    `${sb}/auth/v1/.well-known/oauth-authorization-server`,
  ]) {
    const r = await fetch(u).catch(() => null);
    if (r?.ok) return json(200, await r.json());
  }
  return json(502, { error: "No pude leer los metadatos OAuth de Supabase" });
}

/** Atiende cualquier ruta del servidor MCP. */
export async function manejarPeticion(req: Request): Promise<Response> {
  const ruta = new URL(req.url).pathname.replace(/\/$/, "") || "/";
  const base = urlBase(req);

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (ruta.startsWith("/.well-known/oauth-protected-resource")) {
    // RFC 9728: el recurso /mcp/lili publica sus metadatos en /.well-known/oauth-protected-resource/mcp/lili
    const sufijo = ruta.slice("/.well-known/oauth-protected-resource".length);
    return json(200, metadatosRecurso(base, RUTA_MCP.test(sufijo) ? sufijo : "/mcp"));
  }
  if (
    ruta.startsWith("/.well-known/oauth-authorization-server") ||
    ruta.startsWith("/.well-known/openid-configuration")
  ) {
    return metadatosAutorizacion();
  }
  if (ruta === "/" && req.method === "GET") return json(200, { nombre: "ProDo MCP", mcp: `${base}/mcp` });
  if (!RUTA_MCP.test(ruta)) return json(404, { error: "No encontrado" });

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const ctx = token ? await contexto(token) : null;
  if (!ctx) {
    return json(
      401,
      { error: "invalid_token", error_description: "Inicia sesión en ProDo para usar estas herramientas." },
      { "WWW-Authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource${ruta}"` },
    );
  }
  if (req.method !== "POST") {
    // Modo sin estado: no hay flujo SSE de servidor a cliente ni sesiones que borrar
    return json(405, { jsonrpc: "2.0", error: { code: -32000, message: "Método no permitido" }, id: null });
  }

  const servidor = crearServidorMcp(ctx, token);
  const transporte = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await servidor.connect(transporte);
  const respuesta = await transporte.handleRequest(req);
  const cabeceras = new Headers(respuesta.headers);
  for (const [k, v] of Object.entries(CORS)) cabeceras.set(k, v);
  await transporte.close();
  await servidor.close();
  return new Response(respuesta.body, { status: respuesta.status, headers: cabeceras });
}
