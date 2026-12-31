// Cuentas vinculadas de punta a punta contra Supabase local: token OAuth real → MCP → RLS.
// Crea usuarios nuevos en cada corrida para no dejar vínculos en las cuentas de ejemplo.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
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

const opciones = (cabeceras: Record<string, string> = {}) => ({
  db: { schema: "prodo" as const },
  global: { headers: cabeceras },
  auth: { persistSession: false, autoRefreshToken: false },
});

/** Cuenta nueva con sesión "de la web" (sin client_id) y perfil de ProDo. */
async function nuevaCuenta(nombre: string) {
  const sb = createClient(SB, ANON, opciones());
  const correo = `${nombre}-${randomUUID().slice(0, 8)}@ejemplo.com`;
  const { data, error } = await sb.auth.signUp({ email: correo, password: "prodo1234" });
  if (error || !data.session) throw new Error(`No pude crear ${correo}: ${error?.message}`);
  const id = data.user!.id;
  const perfil = await sb.from("perfiles").insert({ id, correo, nombre });
  if (perfil.error) throw new Error(perfil.error.message);
  const alias = await sb.rpc("poner_alias", { p_alias: nombre });
  if (alias.error) throw new Error(alias.error.message);
  return { sb, id, correo };
}
type Cuenta = Awaited<ReturnType<typeof nuevaCuenta>>;

/** Token OAuth como el que recibe Claude: registro dinámico → consentimiento → canje. */
async function tokenOauth(cuenta: Cuenta) {
  const redirect = "http://localhost:9999/callback";
  const registro = await (
    await fetch(meta.registration_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Claude (prueba multicuenta)",
        redirect_uris: [redirect],
        token_endpoint_auth_method: "none",
      }),
    })
  ).json();
  const verificador = randomBytes(32).toString("base64url");
  const auth = new URL(meta.authorization_endpoint);
  Object.entries({
    response_type: "code",
    client_id: registro.client_id,
    redirect_uri: redirect,
    code_challenge: createHash("sha256").update(verificador).digest("base64url"),
    code_challenge_method: "S256",
    state: "xyz",
    scope: "openid email",
  }).forEach(([k, v]) => auth.searchParams.set(k, v));
  const r = await fetch(auth, { redirect: "manual" });
  const authorizationId = new URL(r.headers.get("location")!).searchParams.get("authorization_id")!;
  await cuenta.sb.auth.oauth.getAuthorizationDetails(authorizationId);
  const ok = await cuenta.sb.auth.oauth.approveAuthorization(authorizationId, {
    skipBrowserRedirect: true,
  });
  const tok = await (
    await fetch(meta.token_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: new URL(ok.data!.redirect_url).searchParams.get("code")!,
        redirect_uri: redirect,
        client_id: registro.client_id,
        code_verifier: verificador,
      }),
    })
  ).json();
  return tok.access_token as string;
}

/** SQL directo en la base local (solo para preparar situaciones de prueba). */
function sql(consulta: string) {
  execFileSync("docker", [
    "exec",
    "supabase_db_prodo",
    "psql",
    "-U",
    "postgres",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    consulta,
  ]);
}

/** Envejece un código para no esperar 10 minutos (solo en la base local). */
function vencerCodigos(accesoId: string) {
  sql(
    `update prodo.codigos_vinculo set vence_en = now() - interval '1 minute' where acceso_id = '${accesoId}'`,
  );
}

describe.skipIf(!meta?.registration_endpoint)("MCP con cuentas vinculadas", () => {
  let http: HttpServer;
  let base: string;
  let jojo: Cuenta;
  let lili: Cuenta;
  let token: string;
  let mcp: Client;
  let vinculo: string;

  /** Llama una herramienta y devuelve el JSON de la respuesta o el texto del error. */
  async function llamar(name: string, args: Record<string, unknown> = {}) {
    const r = await mcp.callTool({ name, arguments: args });
    const texto = (r.content as { text: string }[])[0].text;
    return { error: r.isError ? texto : null, datos: r.isError ? null : JSON.parse(texto) };
  }

  async function ok(name: string, args: Record<string, unknown> = {}) {
    const r = await llamar(name, args);
    expect(r.error).toBeNull();
    return r.datos;
  }

  const tareasDe = async (c: Cuenta) =>
    (await c.sb.from("tareas").select("*").eq("dueno_id", c.id).order("titulo")).data!;

  beforeAll(async () => {
    const { manejar } = await import("../src/servidor");
    http = createServer((req, res) => void manejar(req, res));
    await new Promise<void>((listo) => http.listen(0, listo));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    jojo = await nuevaCuenta("jojo");
    lili = await nuevaCuenta("lili");
    token = await tokenOauth(jojo);
    mcp = new Client({ name: "prueba", version: "1.0.0" });
    await mcp.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
  }, 60_000);

  afterAll(async () => {
    await mcp?.close();
    http?.close();
  });

  it("el token OAuth trae client_id y la sesión de la web no", async () => {
    const claims = (t: string) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString());
    expect(claims(token).client_id).toBeTruthy();
    const sesion = (await jojo.sb.auth.getSession()).data.session!.access_token;
    expect(claims(sesion).client_id).toBeUndefined();
  });

  it("sin vínculos todo funciona como antes", async () => {
    const { tools } = await mcp.listTools();
    expect(tools.map((t) => t.name)).toContain("listar_cuentas");
    expect(tools.filter((t) => /vincul|cambiar_de_cuenta|alias/.test(t.name))).toEqual([]);
    for (const t of tools.filter((t) => t.name !== "listar_cuentas")) {
      expect(t.inputSchema.properties).toHaveProperty("cuenta");
      expect(t.inputSchema.required ?? []).not.toContain("cuenta");
    }

    const tarea = await ok("crear_tarea", { titulo: "Sin vínculos" });
    expect(tarea.cuenta).toBeUndefined();
    expect(tarea.titulo).toBe("Sin vínculos");
    expect(Array.isArray(await ok("buscar_tareas"))).toBe(true);
    expect(await ok("listar_cuentas")).toEqual([{ alias: "jojo", propia: true }]);
    expect((await llamar("crear_tarea", { titulo: "x", cuenta: "lili" })).error).toContain("lili");
    await ok("borrar_tarea", { id: tarea.id });
    expect(await tareasDe(jojo)).toEqual([]);
  });

  it("el código vence, sirve una sola vez y el token OAuth no puede crear vínculos", async () => {
    const oauth = createClient(SB, ANON, opciones({ Authorization: `Bearer ${token}` }));
    expect((await oauth.rpc("crear_codigo_vinculo")).error).toBeTruthy();

    const codigo = async () => {
      const r = await jojo.sb.rpc("crear_codigo_vinculo");
      expect(r.error).toBeNull();
      const fila = Array.isArray(r.data) ? r.data[0] : r.data;
      return (fila as { codigo: string }).codigo;
    };

    const vencido = await codigo();
    vencerCodigos(jojo.id);
    // Un código que no sirve devuelve null (no error, para no perder la cuenta de intentos)
    expect((await lili.sb.rpc("aceptar_codigo_vinculo", { p_codigo: vencido })).data).toBeNull();

    const bueno = await codigo();
    const aceptado = await lili.sb.rpc("aceptar_codigo_vinculo", { p_codigo: bueno });
    expect(aceptado.error).toBeNull();
    vinculo = aceptado.data as string;
    expect((await lili.sb.rpc("aceptar_codigo_vinculo", { p_codigo: bueno })).data).toBeNull();

    expect(await ok("listar_cuentas")).toEqual(
      expect.arrayContaining([
        { alias: "jojo", propia: true },
        { alias: "lili", propia: false },
      ]),
    );
  });

  it("omitir cuenta o usar un alias inexistente da error y no cambia nada", async () => {
    const omitida = await llamar("crear_tarea", { titulo: "No debe existir" });
    expect(omitida.error).toContain("jojo");
    expect(omitida.error).toContain("lili");
    expect((await llamar("buscar_tareas")).error).toContain("cuenta");
    const otra = await llamar("crear_tarea", { titulo: "No debe existir", cuenta: "mamá" });
    expect(otra.error).toContain("mamá");
    expect(await tareasDe(jojo)).toEqual([]);
    expect(await tareasDe(lili)).toEqual([]);
  });

  it.each(["jojo", "lili"])("crear, leer, editar, completar y borrar en %s", async (cuenta) => {
    const [propia, ajena] = cuenta === "jojo" ? [jojo, lili] : [lili, jojo];
    const creada = await ok("crear_tarea", {
      cuenta: cuenta.toUpperCase(),
      titulo: `Ciclo ${cuenta}`,
      bloques: [{ tipo: "checkbox", contenido: "paso" }],
    });
    expect(creada.cuenta).toBe(cuenta);
    const id = creada.resultado.id as string;
    expect(creada.resultado.dueno_id).toBe(propia.id);
    expect(creada.resultado.creada_por_ia).toBe(true);
    expect(await tareasDe(ajena)).toEqual([]);

    const vista = await ok("ver_tarea", { cuenta, id });
    expect(vista.resultado.bloques).toHaveLength(1);
    const lista = await ok("buscar_tareas", { cuenta });
    expect(lista.cuenta).toBe(cuenta);
    expect(lista.resultado.map((t: { id: string }) => t.id)).toEqual([id]);

    await ok("editar_tarea", { cuenta, id, titulo: `Editada ${cuenta}` });
    await ok("completar_tarea", { cuenta, id });
    const [fila] = await tareasDe(propia);
    expect(fila).toMatchObject({
      titulo: `Editada ${cuenta}`,
      completada: true,
      completada_por: propia.id,
    });

    await ok("borrar_tarea", { cuenta, id });
    expect(await tareasDe(propia)).toEqual([]);
  });

  it("un id de otra cuenta falla y no cambia nada", async () => {
    // Todo esto es de jojo; se intenta usar con cuenta lili
    const lista = (await ok("crear_grupo", { cuenta: "jojo", nombre: "Lista de jojo" })).resultado;
    const tarea = (
      await ok("crear_tarea", {
        cuenta: "jojo",
        titulo: "De jojo",
        grupo_id: lista.id,
        bloques: [{ tipo: "checkbox", contenido: "a" }],
      })
    ).resultado;
    const bloque = tarea.bloques[0].id as string;
    const etiqueta = (
      await ok("etiquetar_tarea", { cuenta: "jojo", tarea_id: tarea.id, etiqueta: "mía" })
    ).resultado.etiqueta.id as string;
    const plantilla = (await ok("guardar_plantilla", { cuenta: "jojo", tarea_id: tarea.id }))
      .resultado.id as string;
    const recordatorio = (
      await ok("poner_recordatorio", {
        cuenta: "jojo",
        tarea_id: tarea.id,
        cuando: new Date(Date.now() + 86_400_000).toISOString(),
      })
    ).resultado.id as string;
    const suya = (await ok("crear_tarea", { cuenta: "lili", titulo: "De lili" })).resultado;
    const antes = await tareasDe(jojo);

    const intentos: [string, Record<string, unknown>][] = [
      ["ver_tarea", { id: tarea.id }],
      ["editar_tarea", { id: tarea.id, titulo: "robada" }],
      ["completar_tarea", { id: tarea.id }],
      ["poner_en_hoy", { id: tarea.id }],
      ["poner_en_hoy", { id: tarea.id, en_hoy: false }],
      ["borrar_tarea", { id: tarea.id }],
      ["mover_tarea", { id: suya.id, grupo_id: lista.id }],
      ["crear_tarea", { titulo: "colada", grupo_id: lista.id }],
      ["crear_grupo", { nombre: "colada", tipo: "seccion", padre_id: lista.id }],
      ["buscar_tareas", { grupo_id: lista.id }],
      ["editar_grupo", { id: lista.id, nombre: "robada" }],
      ["archivar_grupo", { id: lista.id }],
      ["borrar_grupo", { id: lista.id }],
      ["compartir", { grupo_id: lista.id, correo: lili.correo }],
      ["agregar_bloques", { tarea_id: tarea.id, bloques: [{ tipo: "texto", contenido: "x" }] }],
      [
        "agregar_bloques",
        { tarea_id: suya.id, despues_de: bloque, bloques: [{ tipo: "texto", contenido: "x" }] },
      ],
      ["editar_bloque", { id: bloque, contenido: "robado" }],
      ["marcar_checkbox", { id: bloque }],
      ["reordenar_bloques", { tarea_id: tarea.id, ids: [bloque] }],
      ["borrar_bloque", { id: bloque }],
      ["quitar_etiqueta", { tarea_id: suya.id, etiqueta }],
      ["buscar_tareas", { etiqueta }],
      ["crear_desde_plantilla", { plantilla_id: plantilla }],
      ["borrar_plantilla", { id: plantilla }],
      ["editar_recordatorio", { id: recordatorio, pantalla_completa: false }],
      ["quitar_recordatorio", { id: recordatorio }],
      ["listar_recordatorios", { tarea_id: tarea.id }],
    ];
    for (const [nombre, args] of intentos) {
      const r = await llamar(nombre, { ...args, cuenta: "lili" });
      expect(r.error, `${nombre} ${JSON.stringify(args)}`).toContain('Cuenta "lili"');
    }

    expect(await tareasDe(jojo)).toEqual(antes);
    expect((await tareasDe(lili)).map((t) => [t.titulo, t.grupo_id])).toEqual([["De lili", null]]);
    const grupos = (await jojo.sb.from("grupos").select("nombre, archivado")).data;
    expect(grupos).toEqual([{ nombre: "Lista de jojo", archivado: false }]);
    const bloques = (await jojo.sb.from("bloques").select("contenido, marcado")).data;
    expect(bloques).toEqual([{ contenido: "a", marcado: false }]);
    expect((await jojo.sb.from("recordatorios").select("id")).data).toHaveLength(1);
    expect((await lili.sb.from("recordatorios").select("id")).data).toEqual([]);
  });

  it("con argumentos inválidos no se registra ninguna actuación", async () => {
    const cuantas = async () =>
      (await lili.sb.rpc("actividad_en_mi_cuenta", { p_limite: 200 })).data as unknown[];
    const antes = (await cuantas()).length;
    const r = await llamar("crear_tarea", { cuenta: "lili", titulo: "" });
    expect(r.error).toContain("inválidos");
    expect((await cuantas()).length).toBe(antes);
  });

  it("archivar o reordenar sin permiso de edición da error, no un falso hecho", async () => {
    const lista = (await ok("crear_grupo", { cuenta: "lili", nombre: "Solo lectura" })).resultado;
    const tarea = (
      await ok("crear_tarea", {
        cuenta: "lili",
        titulo: "Para leer",
        grupo_id: lista.id,
        bloques: [
          { tipo: "checkbox", contenido: "uno" },
          { tipo: "checkbox", contenido: "dos" },
        ],
      })
    ).resultado;
    const bloqueado = await llamar("compartir", {
      cuenta: "lili",
      grupo_id: lista.id,
      correo: jojo.correo,
    });
    expect(bloqueado.error).toContain("No puedes compartirte");
    const compartido = await lili.sb
      .from("compartidos")
      .insert({ grupo_id: lista.id, usuario_id: jojo.id, rol: "lector" });
    expect(compartido.error).toBeNull();

    const archivar = await llamar("archivar_grupo", { cuenta: "jojo", id: lista.id });
    expect(archivar.error).toContain("no puedes archivarlo");
    const ids = tarea.bloques.map((b: { id: string }) => b.id).reverse();
    const reordenar = await llamar("reordenar_bloques", {
      cuenta: "jojo",
      tarea_id: tarea.id,
      ids,
    });
    expect(reordenar.error).toContain("No puedes reordenar");
  });

  it("si se apaga abrir_actuacion, la cuenta propia sigue funcionando", async () => {
    const funcion = "function prodo.abrir_actuacion(text, text)";
    sql(`revoke execute on ${funcion} from authenticated`);
    try {
      const propia = await ok("buscar_tareas", { cuenta: "jojo" });
      expect(propia.cuenta).toBe("jojo");
      expect((await llamar("buscar_tareas", { cuenta: "lili" })).error).toBeTruthy();
    } finally {
      sql(`grant execute on ${funcion} to authenticated`);
    }
  });

  it("un recordatorio creado para lili queda a su nombre", async () => {
    const tarea = (await ok("crear_tarea", { cuenta: "lili", titulo: "Cita" })).resultado;
    const r = await ok("poner_recordatorio", {
      cuenta: "lili",
      tarea_id: tarea.id,
      cuando: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect(r.resultado.usuario_id).toBe(lili.id);
    expect((await lili.sb.from("recordatorios").select("usuario_id")).data).toEqual([
      { usuario_id: lili.id },
    ]);
    const deJojo = await jojo.sb.from("recordatorios").select("id").eq("id", r.resultado.id);
    expect(deJojo.data).toEqual([]);
  });

  it("llamadas simultáneas a cuentas distintas no se mezclan", async () => {
    const respuestas = await Promise.all(
      Array.from({ length: 12 }, (_, i) => {
        const cuenta = i % 2 ? "lili" : "jojo";
        return ok("crear_tarea", { cuenta, titulo: `Paralela ${cuenta} ${i}` });
      }),
    );
    for (const r of respuestas) {
      expect(r.resultado.titulo).toContain(r.cuenta);
      expect(r.resultado.dueno_id).toBe(r.cuenta === "lili" ? lili.id : jojo.id);
    }
  });

  it("lili ve la actividad en su cuenta y no puede actuar en la de jojo", async () => {
    const actividad = await lili.sb.rpc("actividad_en_mi_cuenta", { p_limite: 100 });
    expect(actividad.error).toBeNull();
    const filas = actividad.data as { actor_nombre: string; herramienta: string }[];
    expect(filas.map((f) => f.herramienta)).toContain("crear_tarea");
    expect(filas.every((f) => f.actor_nombre === "jojo")).toBe(true);
    const cuentas = await lili.sb.rpc("cuentas_mcp");
    expect(cuentas.data).toEqual([{ alias: "lili", propia: true }]);
  });

  it("las lecturas del widget no llenan la actividad y su actuación no sirve para escribir", async () => {
    const r = await mcp.callTool({ name: "resumen_widget", arguments: { cuenta: "lili" } });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toEqual(JSON.parse((r.content as { text: string }[])[0].text));

    const actividad = await lili.sb.rpc("actividad_en_mi_cuenta", { p_limite: 200 });
    const herramientas = (actividad.data as { herramienta: string }[]).map((f) => f.herramienta);
    expect(herramientas).toContain("crear_tarea");
    expect(herramientas).not.toContain("resumen_widget");

    const autorizacion = { Authorization: `Bearer ${token}` };
    const abierta = await createClient(SB, ANON, opciones(autorizacion)).rpc("abrir_actuacion", {
      p_alias: "lili",
      p_herramienta: "resumen_widget",
    });
    const widget = createClient(
      SB,
      ANON,
      opciones({ ...autorizacion, "x-prodo-actuacion": abierta.data as string }),
    );
    expect((await widget.from("tareas").select("id")).error).toBeNull();
    const escrita = await widget.from("tareas").update({ titulo: "oculta" }).eq("dueno_id", lili.id);
    expect(escrita.error).toBeTruthy();
    expect((await tareasDe(lili)).map((t) => t.titulo)).not.toContain("oculta");
  });

  it("una cabecera inventada o de un vínculo revocado es un error, nunca la cuenta propia", async () => {
    const autorizacion = { Authorization: `Bearer ${token}` };
    const conCabecera = (actuacion: string) =>
      createClient(SB, ANON, opciones({ ...autorizacion, "x-prodo-actuacion": actuacion }));
    expect((await conCabecera(randomUUID()).from("tareas").select("id")).error).toBeTruthy();

    const abierta = await createClient(SB, ANON, opciones(autorizacion)).rpc("abrir_actuacion", {
      p_alias: "lili",
      p_herramienta: "buscar_tareas",
    });
    expect(abierta.error).toBeNull();
    const previa = conCabecera(abierta.data as string);
    expect((await previa.from("tareas").select("id")).error).toBeNull();

    expect((await lili.sb.rpc("desvincular_cuenta", { p_vinculo: vinculo })).error).toBeNull();

    expect((await previa.from("tareas").select("id")).error).toBeTruthy();
    const r = await llamar("crear_tarea", { cuenta: "lili", titulo: "Tras desvincular" });
    expect(r.error).toContain("lili");
    for (const c of [jojo, lili]) {
      expect((await tareasDe(c)).map((t) => t.titulo)).not.toContain("Tras desvincular");
    }
    // Sin vínculos vuelve a funcionar sin indicar cuenta
    const tarea = await ok("crear_tarea", { titulo: "Otra vez sola" });
    expect(tarea.dueno_id).toBe(jojo.id);
  });
});
