// Flujo OAuth completo como lo hace Claude: registro dinámico → authorize → consentimiento → token → MCP.
import { createHash, randomBytes } from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SB = "http://127.0.0.1:54321";
const ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
process.env.SUPABASE_URL = SB;
process.env.SUPABASE_ANON_KEY = ANON;

const meta = await fetch(`${SB}/auth/v1/.well-known/oauth-authorization-server`)
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);

const b64url = (b: Buffer) => b.toString("base64url");

describe.skipIf(!meta?.registration_endpoint)("OAuth de Supabase + MCP", () => {
  let http: HttpServer;
  let base: string;
  beforeAll(async () => {
    const { manejar } = await import("../src/servidor");
    http = createServer((req, res) => void manejar(req, res));
    await new Promise<void>((ok) => http.listen(0, ok));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  });
  afterAll(() => http?.close());

  it("un cliente se registra, el usuario consiente y el token sirve en el MCP", async () => {
    const redirect = "http://localhost:9999/callback";
    // 1. Registro dinámico (lo hace Claude al agregar el conector)
    const cliente = await (
      await fetch(meta.registration_endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_name: "Claude (prueba)",
          redirect_uris: [redirect],
          token_endpoint_auth_method: "none",
        }),
      })
    ).json();
    expect(cliente.client_id).toBeTruthy();

    // 2. Autorización con PKCE → redirige a la pantalla de consentimiento de la web
    const verificador = b64url(randomBytes(32));
    const reto = b64url(createHash("sha256").update(verificador).digest());
    const auth = new URL(meta.authorization_endpoint);
    Object.entries({
      response_type: "code",
      client_id: cliente.client_id,
      redirect_uri: redirect,
      code_challenge: reto,
      code_challenge_method: "S256",
      state: "xyz",
      scope: "openid email",
    }).forEach(([k, v]) => auth.searchParams.set(k, v));
    const r1 = await fetch(auth, { redirect: "manual" });
    const consent = new URL(r1.headers.get("location")!);
    expect(consent.pathname).toBe("/oauth/consent");
    const authorizationId = consent.searchParams.get("authorization_id")!;

    // 3. El usuario (con sesión en la web) aprueba
    const sb = createClient(SB, ANON, { auth: { persistSession: false } });
    await sb.auth.signInWithPassword({ email: "ana@ejemplo.com", password: "prodo1234" });
    const det = await sb.auth.oauth.getAuthorizationDetails(authorizationId);
    expect(det.error).toBeNull();
    const ok = await sb.auth.oauth.approveAuthorization(authorizationId, {
      skipBrowserRedirect: true,
    });
    const vuelta = new URL(ok.data!.redirect_url);
    expect(vuelta.searchParams.get("state")).toBe("xyz");

    // 4. Canje del código por el token
    const tok = await (
      await fetch(meta.token_endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: vuelta.searchParams.get("code")!,
          redirect_uri: redirect,
          client_id: cliente.client_id,
          code_verifier: verificador,
        }),
      })
    ).json();
    expect(tok.access_token).toBeTruthy();

    // 5. El token del usuario funciona en el MCP (y RLS ve las tareas de Ana)
    const llamar = (cuerpo: object) =>
      fetch(`${base}/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tok.access_token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify(cuerpo),
      }).then((r) => r.json());
    await llamar({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "t", version: "1" },
      },
    });
    const res = await llamar({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "buscar_tareas", arguments: { texto: "capítulo" } },
    });
    const tareas = JSON.parse(res.result.content[0].text);
    expect(tareas.map((t: { titulo: string }) => t.titulo)).toContain("Entregar capítulo 1");
  });
});
