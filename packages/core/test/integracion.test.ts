// Pruebas contra Supabase local (pnpm db:start). Si no está corriendo, se saltan.
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import {
  ESQUEMA,
  asegurarPerfil,
  ejecutarAccion,
  type ClienteSupabase,
  type Contexto,
  type Database,
} from "../src";

const URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
// Clave anon pública de demostración del stack local de Supabase (no es un secreto)
const ANON =
  process.env.SUPABASE_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";

const disponible = await fetch(`${URL}/auth/v1/health`, { headers: { apikey: ANON } })
  .then((r) => r.ok)
  .catch(() => false);

async function sesion(correo: string): Promise<Contexto> {
  const supabase: ClienteSupabase = createClient<Database, typeof ESQUEMA>(URL, ANON, {
    db: { schema: ESQUEMA },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.signInWithPassword({
    email: correo,
    password: "prodo1234",
  });
  if (error) throw error;
  return { supabase, usuarioId: data.user.id, origen: "ia" };
}

describe.skipIf(!disponible)("acciones contra Supabase local", () => {
  let ana: Contexto;
  let beto: Contexto;
  const PENDIENTES = "aaaaaaaa-0000-4000-8000-000000000003";

  beforeAll(async () => {
    ana = await sesion("ana@ejemplo.com");
    beto = await sesion("beto@ejemplo.com");
  });

  it("crea una tarea con bloques y la marca como creada por IA", async () => {
    const t = (await ejecutarAccion(
      "crear_tarea",
      {
        titulo: "Prueba vitest",
        grupo_id: PENDIENTES,
        color: "verde",
        bloques: [
          { tipo: "titulo", contenido: "Pasos" },
          { tipo: "checkbox", contenido: "uno" },
          { tipo: "texto", contenido: "nota intermedia" },
          { tipo: "checkbox", contenido: "dos", nivel: 1 },
        ],
      },
      ana,
    )) as {
      id: string;
      creada_por_ia: boolean;
      bloques: { tipo: string; posicion: number }[];
      rol: string;
    };
    expect(t.creada_por_ia).toBe(true);
    expect(t.rol).toBe("dueno");
    expect(t.bloques.map((b) => b.tipo)).toEqual(["titulo", "checkbox", "texto", "checkbox"]);

    // Beto (editor del proyecto) la ve, agrega un bloque en medio y la completa
    const nuevos = (await ejecutarAccion(
      "agregar_bloques",
      {
        tarea_id: t.id,
        bloques: [{ tipo: "checkbox", contenido: "uno y medio" }],
        despues_de: (t.bloques as unknown as { id: string }[])[1].id,
      },
      beto,
    )) as { posicion: number }[];
    expect(nuevos[0].posicion).toBe(2);
    const vista = (await ejecutarAccion("ver_tarea", { id: t.id }, beto)) as {
      bloques: { contenido: string }[];
      rol: string;
    };
    expect(vista.rol).toBe("editor");
    expect(vista.bloques.map((b) => b.contenido)).toEqual([
      "Pasos",
      "uno",
      "uno y medio",
      "nota intermedia",
      "dos",
    ]);

    const ids = (vista.bloques as unknown as { id: string }[]).map((b) => b.id).reverse();
    await ejecutarAccion("reordenar_bloques", { tarea_id: t.id, ids }, beto);
    const otra = (await ejecutarAccion("ver_tarea", { id: t.id }, ana)) as {
      bloques: { id: string }[];
    };
    expect(otra.bloques.map((b) => b.id)).toEqual(ids);

    await ejecutarAccion("completar_tarea", { id: t.id }, beto);
    const pendientes = (await ejecutarAccion(
      "buscar_tareas",
      { texto: "vitest" },
      ana,
    )) as unknown[];
    expect(pendientes).toHaveLength(0);
    const todas = (await ejecutarAccion(
      "buscar_tareas",
      { texto: "nota intermedia", estado: "todas" },
      ana,
    )) as {
      id: string;
    }[];
    expect(todas.map((x) => x.id)).toContain(t.id);

    await ejecutarAccion("borrar_tarea", { id: t.id }, ana);
  });

  it("crea grupos anidados y los busca", async () => {
    const g = (await ejecutarAccion(
      "crear_grupo",
      { nombre: "Grupo vitest", tipo: "espacio", icono: "🧪" },
      ana,
    )) as {
      id: string;
    };
    const h = (await ejecutarAccion("crear_grupo", { nombre: "Hijo", padre_id: g.id }, ana)) as {
      id: string;
    };
    await expect(ejecutarAccion("editar_grupo", { id: g.id, padre_id: h.id }, ana)).rejects.toThrow(
      /dentro de sí mismo/,
    );
    const lista = (await ejecutarAccion("listar_grupos", {}, ana)) as { id: string }[];
    expect(lista.map((x) => x.id)).toEqual(expect.arrayContaining([g.id, h.id]));
    // Las tareas no van directo en un grupo de listas
    await expect(
      ejecutarAccion("crear_tarea", { titulo: "x", grupo_id: g.id }, ana),
    ).rejects.toThrow(/en una lista/);
    // Una lista no va dentro de otra lista
    await expect(
      ejecutarAccion("crear_grupo", { nombre: "Nieta", padre_id: h.id }, ana),
    ).rejects.toThrow(/dentro de un grupo/);
    // Borrar el grupo deja sus listas sueltas
    await ejecutarAccion("borrar_grupo", { id: g.id }, ana);
    const despues = (await ejecutarAccion("listar_grupos", {}, ana)) as {
      id: string;
      padre_id: string | null;
    }[];
    expect(despues.find((x) => x.id === h.id)?.padre_id).toBeNull();
    await ejecutarAccion("borrar_grupo", { id: h.id }, ana);
  });

  it("etiqueta, comparte y asigna", async () => {
    const t = (await ejecutarAccion("crear_tarea", { titulo: "Compartir vitest" }, ana)) as {
      id: string;
    };
    await ejecutarAccion(
      "etiquetar_tarea",
      { tarea_id: t.id, etiqueta: "#vitest", color: "azul" },
      ana,
    );
    const porEtiqueta = (await ejecutarAccion("buscar_tareas", { etiqueta: "vitest" }, ana)) as {
      id: string;
    }[];
    expect(porEtiqueta.map((x) => x.id)).toContain(t.id);

    await expect(
      ejecutarAccion("asignar_tarea", { tarea_id: t.id, usuario: "beto@ejemplo.com" }, ana),
    ).rejects.toThrow(/no tiene acceso/);
    await ejecutarAccion(
      "compartir",
      { tarea_id: t.id, correo: "beto@ejemplo.com", rol: "lector" },
      ana,
    );
    await ejecutarAccion("asignar_tarea", { tarea_id: t.id, usuario: "beto@ejemplo.com" }, ana);
    const asignadas = (await ejecutarAccion("buscar_tareas", { asignado_a: "yo" }, beto)) as {
      id: string;
    }[];
    expect(asignadas.map((x) => x.id)).toContain(t.id);

    // Beto es lector: no puede editar
    await expect(ejecutarAccion("editar_tarea", { id: t.id, titulo: "x" }, beto)).rejects.toThrow(
      /no puedes/,
    );
    // Beto recibió notificaciones (compartido y asignada)
    const { data: notifs } = await beto.supabase
      .from("notificaciones")
      .select("tipo")
      .eq("tarea_id", t.id);
    expect(notifs?.map((n) => n.tipo).sort()).toEqual(["asignada", "compartido"]);

    await ejecutarAccion("quitar_etiqueta", { tarea_id: t.id, etiqueta: "vitest" }, ana);
    await ejecutarAccion("dejar_de_compartir", { tarea_id: t.id, correo: "beto@ejemplo.com" }, ana);
    await ejecutarAccion("borrar_tarea", { id: t.id }, ana);
    await ana.supabase.from("etiquetas").delete().eq("nombre", "vitest");
  });

  it("crea el perfil la primera vez que alguien entra (sin trigger en auth.users)", async () => {
    const sb: ClienteSupabase = createClient<Database, typeof ESQUEMA>(URL, ANON, {
      db: { schema: ESQUEMA },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const correo = `nuevo-${Date.now()}@ejemplo.com`;
    const { data } = await sb.auth.signUp({ email: correo, password: "prodo1234" });
    const { data: antes } = await sb.from("perfiles").select("id").eq("correo", correo);
    expect(antes).toHaveLength(0);
    await asegurarPerfil(sb, data.user!);
    await asegurarPerfil(sb, data.user!); // repetir no falla
    const { data: despues } = await sb.from("perfiles").select("correo").eq("id", data.user!.id);
    expect(despues).toEqual([{ correo }]);
  });

  it("Auth puede borrar a un usuario con tareas y bloques (borrado en cascada)", async () => {
    // Clave service_role pública de demostración del stack local (no es un secreto)
    const SERVICIO =
      process.env.SUPABASE_SERVICE_ROLE_KEY ??
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
    const admin = createClient(URL, SERVICIO, { auth: { persistSession: false } });
    const correo = `borrar-${Date.now()}@ejemplo.com`;
    const { data: u } = await admin.auth.admin.createUser({
      email: correo,
      password: "prodo1234",
      email_confirm: true,
    });
    const ctx = await sesion(correo);
    await asegurarPerfil(ctx.supabase, u.user!);
    await ejecutarAccion(
      "crear_tarea",
      { titulo: "x", bloques: [{ tipo: "texto", contenido: "y" }] },
      ctx,
    );
    const { error } = await admin.auth.admin.deleteUser(u.user!.id);
    expect(error).toBeNull();
  });
});
