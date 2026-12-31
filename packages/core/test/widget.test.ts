// resumen_widget con un cliente simulado (no necesita Supabase).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ejecutarAccion,
  functionDeclarationsGemini,
  ejecutarEnCuenta,
  herramientasMcp,
  juntarHoy,
  venceHoyOAntes,
  type Contexto,
} from "../src";

type Fila = Record<string, unknown>;

/** Solo lo que usa la acción: select, eq, order, range y maybeSingle. */
function contexto(tablas: Record<string, Fila[]>, falla: (tabla: string, cols: string) => boolean = () => false) {
  const from = (tabla: string) => {
    let filas = tablas[tabla] ?? [];
    let columnas = "";
    let una = false;
    const q = {
      select: (c: string) => ((columnas = c), q),
      eq: (c: string, v: unknown) => ((filas = filas.filter((f) => f[c] === v)), q),
      order: () => q,
      range: (a: number, b: number) => ((filas = filas.slice(a, b + 1)), q),
      maybeSingle: () => ((una = true), q),
      then: (ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) =>
        Promise.resolve(
          falla(tabla, columnas)
            ? { data: null, error: { message: "falla" } }
            : { data: una ? (filas[0] ?? null) : filas, error: null },
        ).then(ok, mal),
    };
    return q;
  };
  return { supabase: { from } as never, usuarioId: "yo", origen: "ia" } as Contexto;
}

const grupo = (id: string, extra: Fila = {}) => ({
  id, nombre: id, tipo: "lista", padre_id: null, color: "azul", posicion: 0,
  archivado: false, creado_en: "2026-01-01", ...extra,
});
const tarea = (id: string, extra: Fila = {}) => ({
  id, titulo: id, color: "ninguno", grupo_id: null, completada: false, fecha_limite: null,
  fijada: false, posicion: 0, creado_en: "2026-01-01", ...extra,
});

interface Resumen {
  dia: string;
  apariencia: Record<string, string>;
  listas: { id: string; grupo: string | null; pendientes: number }[];
  sueltas: number;
  hoy: string[];
  tareas: { id: string; lista_id: string | null; en_hoy: boolean; vencida: boolean }[];
  truncado: boolean;
}
const resumen = (ctx: Contexto) => ejecutarAccion("resumen_widget", {}, ctx) as Promise<Resumen>;

const perfil = {
  id: "yo",
  zona_horaria: "America/Panama",
  apariencia: { tema: "sistema", tema_claro: "papel", tema_oscuro: "bosque", acento: "coral" },
};

describe("resumen_widget", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // En Panamá todavía es 31 de diciembre
    vi.setSystemTime(new Date("2027-01-01T02:00:00Z"));
  });
  afterEach(() => void vi.useRealTimers());

  it("arma listas, sueltas y Hoy con la zona del perfil", async () => {
    const r = await resumen(
      contexto({
        perfiles: [perfil],
        grupos: [
          grupo("casa", { tipo: "espacio", posicion: 1 }),
          grupo("super", { padre_id: "casa" }),
          grupo("personal", { posicion: 0 }),
          grupo("columna", { tipo: "seccion", padre_id: "super" }),
          grupo("vieja", { archivado: true }),
        ],
        tareas: [
          tarea("en-seccion", { grupo_id: "columna", posicion: 2 }),
          tarea("vence-hoy", { grupo_id: "personal", fecha_limite: "2027-01-01T04:00:00Z" }),
          tarea("manana", { grupo_id: "personal", fecha_limite: "2027-01-01T06:00:00Z" }),
          tarea("vencida", { fecha_limite: "2026-12-30T12:00:00Z" }),
          tarea("sol", { grupo_id: "ajena", posicion: 1 }),
          tarea("sol-ayer"),
          tarea("fija", { fijada: true, posicion: 9 }),
          tarea("archivada", { grupo_id: "vieja" }),
          tarea("hecha", { completada: true }),
        ],
        mi_dia: [
          { usuario_id: "yo", tarea_id: "sol", fecha: "2026-12-31" },
          { usuario_id: "yo", tarea_id: "sol-ayer", fecha: "2026-12-30" },
          { usuario_id: "otra", tarea_id: "manana", fecha: "2026-12-31" },
        ],
      }),
    );
    expect(r.dia).toBe("2026-12-31");
    expect(r.apariencia).toEqual(perfil.apariencia);
    expect(r.listas.map((l) => [l.id, l.grupo, l.pendientes])).toEqual([
      ["personal", null, 2],
      ["super", "casa", 1],
    ]);
    expect(r.sueltas).toBe(4);
    expect(r.hoy).toEqual(["vencida", "vence-hoy", "sol"]);
    expect(r.tareas[0].id).toBe("fija");
    expect(r.tareas.map((t) => t.id)).not.toContain("archivada");
    const t = (id: string) => r.tareas.find((x) => x.id === id)!;
    expect(t("en-seccion").lista_id).toBe("super");
    expect(t("sol")).toMatchObject({ lista_id: null, en_hoy: true, vencida: false });
    expect(t("vencida").vencida).toBe(true);
    expect(r.truncado).toBe(false);
  });

  it("recorta a 150 sin quitar las de Hoy y cuenta antes de recortar", async () => {
    const muchas = Array.from({ length: 1200 }, (_, i) => tarea(`t${i}`, { posicion: i }));
    const r = await resumen(
      contexto({
        perfiles: [perfil],
        tareas: muchas,
        mi_dia: [{ usuario_id: "yo", tarea_id: "t1199", fecha: "2026-12-31" }],
      }),
    );
    expect(r.tareas).toHaveLength(150);
    expect(r.hoy).toEqual(["t1199"]);
    expect(r.tareas.at(-1)!.id).toBe("t1199");
    expect(r.sueltas).toBe(1200);
    expect(r.truncado).toBe(true);
    expect(JSON.stringify(r).length).toBeLessThan(50_000);
  });

  it("sin la columna apariencia o sin mi_dia entrega el resto", async () => {
    const r = await resumen(
      contexto(
        { perfiles: [{ id: "yo", zona_horaria: "America/Panama" }], tareas: [tarea("a")] },
        (tabla, cols) => tabla === "mi_dia" || cols.includes("apariencia"),
      ),
    );
    expect(r.apariencia).toEqual({ tema: "oscuro", tema_claro: "claro", tema_oscuro: "oscuro", acento: "lima" });
    expect(r.dia).toBe("2026-12-31");
    expect(r.tareas).toHaveLength(1);
    expect(r.hoy).toEqual([]);
  });

  it("es de solo lectura en MCP y no va a Gemini", () => {
    const h = herramientasMcp().find((t) => t.name === "resumen_widget")!;
    expect(h.annotations.readOnlyHint).toBe(true);
    expect(h.inputSchema.properties).toHaveProperty("cuenta");
    expect(functionDeclarationsGemini().map((f) => f.name)).not.toContain("resumen_widget");
  });

  it("la regla de Hoy no repite tareas ni incluye completadas", () => {
    expect(juntarHoy([{ id: "a" }], [{ id: "a" }, { id: "b" }])).toEqual([{ id: "a" }, { id: "b" }]);
    expect(venceHoyOAntes({ completada: true, fecha_limite: "2020-01-01" }, "2026-12-31")).toBe(false);
  });
});

describe("resumen_widget con datos grandes y cuentas vinculadas", () => {
  /** Cuenta las consultas a tablas. */
  const contar = (ctx: Contexto, consultas: string[]) => {
    const { from } = ctx.supabase as unknown as { from: (t: string) => unknown };
    return { from: (t: string) => (consultas.push(t), from(t)) };
  };

  it("con 40 listas y 900 tareas pesa menos de 50 KB y no consulta por lista", async () => {
    const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const grupos = Array.from({ length: 40 }, (_, i) =>
      grupo(id(i), { nombre: `Lista de prueba ${i}`, posicion: i }),
    );
    const tareas = Array.from({ length: 900 }, (_, i) =>
      tarea(id(1000 + i), {
        titulo: `Tarea pendiente con un título de largo normal ${i}`,
        grupo_id: id(i % 40),
        fecha_limite: "2030-01-01T12:00:00+00:00",
        posicion: i,
      }),
    );
    const consultas: string[] = [];
    const ctx = contexto({ perfiles: [perfil], grupos, tareas });
    const r = await resumen({ ...ctx, supabase: contar(ctx, consultas) as never });
    expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThan(50_000);
    expect(r.listas).toHaveLength(40);
    expect(r.tareas).toHaveLength(150);
    expect(consultas.sort()).toEqual(["grupos", "mi_dia", "perfiles", "tareas"]);
  });

  it("con cuenta, todo sale de la cuenta indicada, incluido el tema", async () => {
    const ajena = { tema: "claro", tema_claro: "sepia", tema_oscuro: "amoled", acento: "cielo" };
    const propia = contexto({ perfiles: [perfil], tareas: [tarea("mia")] });
    // Lo que deja ver RLS con la actuación abierta: los datos de la otra persona
    const otra = contexto({
      perfiles: [perfil, { id: "lili", zona_horaria: "Europe/Madrid", apariencia: ajena }],
      grupos: [grupo("de-lili")],
      tareas: [tarea("suya", { grupo_id: "de-lili" })],
      mi_dia: [
        { usuario_id: "lili", tarea_id: "suya", fecha: "2027-01-01" },
        { usuario_id: "yo", tarea_id: "mia", fecha: "2027-01-01" },
      ],
    });
    const rpc = (datos: Record<string, unknown>) => async (f: string) => ({ data: datos[f], error: null });
    const ctx = {
      ...propia,
      supabase: {
        ...(propia.supabase as object),
        rpc: rpc({
          cuentas_mcp: [{ alias: "Yo", propia: true }, { alias: "Lili", propia: false }],
          abrir_actuacion: "act-1",
        }),
      } as never,
    };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-01T02:00:00Z"));
    try {
      const { cuenta, resultado } = await ejecutarEnCuenta("resumen_widget", { cuenta: "lili" }, ctx, (a) => {
        expect(a).toBe("act-1");
        return { ...(otra.supabase as object), rpc: rpc({ uid: "lili" }) } as never;
      });
      const r = resultado as Resumen & { zona_horaria: string };
      expect(cuenta).toBe("Lili");
      expect(r.apariencia).toEqual(ajena);
      expect(r.zona_horaria).toBe("Europe/Madrid");
      expect(r.dia).toBe("2027-01-01");
      expect(r.listas.map((l) => l.id)).toEqual(["de-lili"]);
      expect(r.tareas.map((t) => t.id)).toEqual(["suya"]);
      expect(r.hoy).toEqual(["suya"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
