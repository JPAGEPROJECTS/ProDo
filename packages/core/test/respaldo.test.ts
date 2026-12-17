// Pruebas del respaldo (exportar/importar) con un cliente de Supabase simulado.
import { describe, expect, it } from "vitest";
import { importarDatos, leerRespaldo, type ClienteSupabase, type Respaldo } from "../src";

const YO = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const ESPACIO = "aaaaaaaa-0000-4000-8000-000000000001";
const LISTA = "aaaaaaaa-0000-4000-8000-000000000002";
const SECCION = "aaaaaaaa-0000-4000-8000-000000000003";
const TAREA = "bbbbbbbb-0000-4000-8000-000000000001";
const BLOQUE = "cccccccc-0000-4000-8000-000000000001";
const ETIQ = "dddddddd-0000-4000-8000-000000000001";

function respaldo(usuario: string): Respaldo {
  return leerRespaldo(
    JSON.stringify({
      app: "ProDo",
      version: 1,
      exportado_en: "2026-12-17T00:00:00Z",
      usuario_id: usuario,
      datos: {
        perfil: { zona_horaria: "America/Bogota", correo: "no@importa.com" },
        grupos: [
          { id: SECCION, padre_id: LISTA, tipo: "seccion", nombre: "Hoy", color: "verde", dueno_id: OTRO },
          { id: LISTA, padre_id: ESPACIO, tipo: "lista", nombre: "Tesis", color: "azul" },
          { id: ESPACIO, padre_id: null, tipo: "espacio", nombre: "UTP", color: "morado" },
        ],
        tareas: [{ id: TAREA, grupo_id: SECCION, titulo: "Capítulo 1", color: "rojo", asignado_a: OTRO }],
        bloques: [{ id: BLOQUE, tarea_id: TAREA, tipo: "checkbox", contenido: "Leer", color: "ninguno", posicion: 0 }],
        etiquetas: [{ id: ETIQ, nombre: "urgente", color: "rojo" }],
        tarea_etiquetas: [{ tarea_id: TAREA, etiqueta_id: ETIQ }],
        mi_dia: [{ tarea_id: TAREA, fecha: "2026-12-17" }],
      },
    }),
  );
}

/** Cliente simulado: guarda los upserts y responde las lecturas que hace importarDatos. */
function clienteFalso() {
  const escrituras: { tabla: string; filas: Record<string, unknown>[] }[] = [];
  const perfil: Record<string, unknown>[] = [];
  const consulta = (tabla: string) => {
    const r = {
      select: () => r,
      in: () => r,
      eq: () => r,
      order: () => r,
      range: () => Promise.resolve(etiquetasLeidas()),
      single: () => Promise.resolve({ data: {}, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
      upsert: (filas: Record<string, unknown>[]) => {
        escrituras.push({ tabla, filas });
        return Promise.resolve({ data: null, error: null });
      },
      update: (c: Record<string, unknown>) => {
        perfil.push(c);
        return r;
      },
    };
    return r;
  };
  function etiquetasLeidas() {
    const e = escrituras.find((x) => x.tabla === "etiquetas");
    return { data: e ? e.filas.map((f) => ({ id: f.id, nombre: f.nombre })) : [], error: null };
  }
  return { cliente: { from: consulta } as unknown as ClienteSupabase, escrituras, perfil };
}

describe("respaldo", () => {
  it("rechaza archivos que no son de ProDo", () => {
    expect(() => leerRespaldo("hola")).toThrow(/no es un respaldo/);
    expect(() => leerRespaldo(JSON.stringify({ app: "Otra" }))).toThrow(/no es un respaldo/);
  });

  it("misma cuenta: conserva ids, crea en orden y sin duplicar", async () => {
    const { cliente, escrituras, perfil } = clienteFalso();
    await importarDatos(cliente, YO, respaldo(YO));

    const grupos = escrituras.filter((e) => e.tabla === "grupos").map((e) => e.filas[0]);
    expect(grupos.map((g) => g.tipo)).toEqual(["espacio", "lista", "seccion"]);
    expect(grupos.every((g) => g.dueno_id === YO)).toBe(true);
    expect(grupos[2]).toMatchObject({ id: SECCION, padre_id: LISTA });

    const tarea = escrituras.find((e) => e.tabla === "tareas")!.filas[0];
    expect(tarea).toMatchObject({ id: TAREA, grupo_id: SECCION, dueno_id: YO, asignado_a: null });

    const te = escrituras.find((e) => e.tabla === "tarea_etiquetas")!.filas[0];
    expect(te.tarea_id).toBe(TAREA);
    expect(perfil[0]).toEqual({ zona_horaria: "America/Bogota" });
  });

  it("otra cuenta: ids nuevos y referencias coherentes", async () => {
    const { cliente, escrituras } = clienteFalso();
    await importarDatos(cliente, YO, respaldo(OTRO));

    const [espacio, lista, seccion] = escrituras.filter((e) => e.tabla === "grupos").map((e) => e.filas[0]);
    expect(espacio.id).not.toBe(ESPACIO);
    expect(lista.padre_id).toBe(espacio.id);
    expect(seccion.padre_id).toBe(lista.id);

    const tarea = escrituras.find((e) => e.tabla === "tareas")!.filas[0];
    expect(tarea.id).not.toBe(TAREA);
    expect(tarea.grupo_id).toBe(seccion.id);
    const bloque = escrituras.find((e) => e.tabla === "bloques")!.filas[0];
    expect(bloque.tarea_id).toBe(tarea.id);
    const miDia = escrituras.find((e) => e.tabla === "mi_dia")!.filas[0];
    expect(miDia).toMatchObject({ usuario_id: YO, tarea_id: tarea.id });
  });

  it("lista cuyo grupo ya no existe queda en la raíz", async () => {
    const { cliente, escrituras } = clienteFalso();
    const r = respaldo(YO);
    r.datos.grupos = r.datos.grupos.filter((g) => g.id !== ESPACIO);
    await importarDatos(cliente, YO, r);
    const lista = escrituras.filter((e) => e.tabla === "grupos").map((e) => e.filas[0]).find((g) => g.id === LISTA);
    expect(lista?.padre_id).toBeNull();
  });
});
