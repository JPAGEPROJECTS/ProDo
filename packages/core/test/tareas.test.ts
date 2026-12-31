// Marca en_hoy de buscar_tareas y completar_tarea repetida. La última parte usa Supabase local.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
  diaLocal,
  ejecutarAccion,
  ejecutarEnCuenta,
  ESQUEMA,
  type ClienteSupabase,
  type Contexto,
  type Database,
} from "../src";

const YO = "11111111-0000-4000-8000-000000000001";
const OTRA = "11111111-0000-4000-8000-000000000002";
const T1 = "22222222-0000-4000-8000-000000000001";
const T2 = "22222222-0000-4000-8000-000000000002";
const ZONA = "America/Panama";

type Fila = Record<string, unknown>;

/** Cliente simulado: aplica eq/neq sobre tablas en memoria. */
function falso(tablas: Record<string, Fila[]>, fallan: string[] = []) {
  const escritas: Fila[] = [];
  const consulta = (tabla: string) => {
    const filtros: ((f: Fila) => boolean)[] = [];
    let cambios: Fila | null = null;
    const resolver = () => {
      if (fallan.includes(tabla)) return { data: null, error: { message: "sin conexión" } };
      const filas = (tablas[tabla] ?? []).filter((f) => filtros.every((p) => p(f)));
      if (cambios)
        for (const f of filas) {
          Object.assign(f, cambios);
          escritas.push(f);
        }
      return { data: filas.map((f) => ({ ...f })), error: null };
    };
    const r = {
      select: () => r,
      order: () => r,
      limit: () => r,
      eq: (c: string, v: unknown) => (filtros.push((f) => f[c] === v), r),
      neq: (c: string, v: unknown) => (filtros.push((f) => f[c] !== v), r),
      update: (c: Fila) => ((cambios = c), r),
      maybeSingle: () => {
        const x = resolver();
        return Promise.resolve({ ...x, data: x.data?.[0] ?? null });
      },
      then: (ok: (v: unknown) => unknown) => Promise.resolve(resolver()).then(ok),
    };
    return r;
  };
  return { cliente: { from: consulta } as unknown as ClienteSupabase, escritas };
}

const HOY = diaLocal(ZONA);
const datos = (mi_dia: Fila[]) => ({
  tareas: [
    { id: T1, titulo: "Uno", completada: false },
    { id: T2, titulo: "Dos", completada: false },
  ],
  perfiles: [
    { id: YO, zona_horaria: ZONA },
    { id: OTRA, zona_horaria: ZONA },
  ],
  mi_dia,
});

const ctx = (supabase: ClienteSupabase): Contexto => ({ supabase, usuarioId: YO, origen: "ia" });

const marcas = (r: unknown) =>
  Object.fromEntries((r as { id: string; en_hoy: boolean }[]).map((t) => [t.id, t.en_hoy]));

describe("buscar_tareas: en_hoy", () => {
  it("marca solo lo puesto en Hoy para el día local", async () => {
    const { cliente } = falso(
      datos([
        { usuario_id: YO, tarea_id: T1, fecha: HOY },
        { usuario_id: YO, tarea_id: T2, fecha: "2000-01-01" },
      ]),
    );
    const r = await ejecutarAccion("buscar_tareas", {}, ctx(cliente));
    expect(marcas(r)).toEqual({ [T1]: true, [T2]: false });
  });

  it("si mi_dia falla, la búsqueda sigue sin marcas", async () => {
    const { cliente } = falso(datos([{ usuario_id: YO, tarea_id: T1, fecha: HOY }]), ["mi_dia"]);
    const r = await ejecutarAccion("buscar_tareas", {}, ctx(cliente));
    expect(marcas(r)).toEqual({ [T1]: false, [T2]: false });
  });

  it("en una cuenta vinculada salen las marcas de esa cuenta", async () => {
    const tablas = datos([
      { usuario_id: YO, tarea_id: T1, fecha: HOY },
      { usuario_id: OTRA, tarea_id: T2, fecha: HOY },
    ]);
    const rpc = (datosRpc: Record<string, unknown>) =>
      Object.assign(falso(tablas).cliente, {
        rpc: async (f: string) => ({ data: datosRpc[f], error: null }),
      });
    const mio = rpc({
      cuentas_mcp: [
        { alias: "Yo", propia: true },
        { alias: "Lili", propia: false },
      ],
      abrir_actuacion: "actuacion",
    });
    const r = await ejecutarEnCuenta("buscar_tareas", { cuenta: "Lili" }, ctx(mio), () =>
      rpc({ uid: OTRA }),
    );
    expect(marcas(r.resultado)).toEqual({ [T1]: false, [T2]: true });
  });
});

describe("completar_tarea repetida", () => {
  it("la segunda llamada responde igual y no vuelve a escribir", async () => {
    const { cliente, escritas } = falso(datos([]));
    const primera = await ejecutarAccion("completar_tarea", { id: T1 }, ctx(cliente));
    const segunda = await ejecutarAccion("completar_tarea", { id: T1 }, ctx(cliente));
    expect(segunda).toMatchObject({ id: T1, completada: true });
    expect(primera).toMatchObject({ id: T1, completada: true });
    expect(escritas).toHaveLength(1);
  });

  it("falla si la tarea no existe o no se puede editar", async () => {
    const { cliente } = falso({ tareas: [] });
    await expect(ejecutarAccion("completar_tarea", { id: T1 }, ctx(cliente))).rejects.toThrow(
      /No encontré/,
    );
  });
});

const URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
// Clave anon pública de demostración del stack local de Supabase (no es un secreto)
const ANON =
  process.env.SUPABASE_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";

const disponible = await fetch(`${URL}/auth/v1/health`, { headers: { apikey: ANON } })
  .then((r) => r.ok)
  .catch(() => false);

describe.skipIf(!disponible)("completar_tarea repetida contra Supabase local", () => {
  it("no crea dos repeticiones", async () => {
    const supabase: ClienteSupabase = createClient<Database, typeof ESQUEMA>(URL, ANON, {
      db: { schema: ESQUEMA },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.signInWithPassword({
      email: "ana@ejemplo.com",
      password: "prodo1234",
    });
    if (error) throw error;
    const ana: Contexto = { supabase, usuarioId: data.user.id, origen: "ia" };
    const titulo = `Repetida ${Date.now()}`;
    const { id } = (await ejecutarAccion(
      "crear_tarea",
      { titulo, repetir: "diaria" },
      ana,
    )) as { id: string };

    await Promise.all([
      ejecutarAccion("completar_tarea", { id }, ana),
      ejecutarAccion("completar_tarea", { id }, ana),
    ]);
    await ejecutarAccion("completar_tarea", { id }, ana);

    const todas = (await ejecutarAccion(
      "buscar_tareas",
      { texto: titulo, estado: "todas" },
      ana,
    )) as { id: string }[];
    expect(todas).toHaveLength(2);
    for (const t of todas) await ejecutarAccion("borrar_tarea", { id: t.id }, ana);
  });
});
