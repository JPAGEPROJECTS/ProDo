// resumen_widget: una sola lectura con todo lo que necesita un widget, y la regla de la vista Hoy
// (la comparte la web: apps/web/src/lib/datos.ts). Si la regla cambia, repetirla en apps/wear.
import { z } from "zod";
import { leerApariencia } from "../apariencia";
import { armarArbol, type Grupo, type NodoGrupo } from "../consultas";
import { definirAccion, revisar, revisarQuiza, type ClienteSupabase, type Color } from "../definicion";
import { diaLocal } from "../utiles";

const LIMITE_TAREAS = 150;
const LARGO_TITULO = 200;
const PAGINA = 1000; // tope de filas por consulta en PostgREST

/** Hoy, primera parte: pendiente cuya fecha límite cae ese día (en la zona dada) o antes. */
export function venceHoyOAntes(
  t: { completada: boolean; fecha_limite: string | null },
  dia: string,
  zona?: string | null,
) {
  return !t.completada && t.fecha_limite !== null && diaLocal(zona, new Date(t.fecha_limite)) <= dia;
}

/** Hoy = las que vencen hoy o antes, más las de "Mi día", sin repetir. */
export function juntarHoy<T extends { id: string }>(porFecha: T[], miDia: T[]): T[] {
  const ids = new Set(porFecha.map((t) => t.id));
  return [...porFecha, ...miDia.filter((t) => !ids.has(t.id))];
}

/** Zona horaria y apariencia; si la columna apariencia aún no existe, solo la zona. */
async function preferencias(supabase: ClienteSupabase, usuarioId: string) {
  const leer = async (columnas: string) =>
    revisarQuiza(
      await supabase.from("perfiles").select(columnas).eq("id", usuarioId).maybeSingle(),
    ) as unknown as { zona_horaria?: string; apariencia?: unknown } | null;
  const perfil = await leer("zona_horaria, apariencia").catch(() =>
    leer("zona_horaria").catch(() => null),
  );
  return {
    zona: perfil?.zona_horaria || "America/Panama",
    apariencia: leerApariencia(perfil?.apariencia),
  };
}

async function idsMiDia(supabase: ClienteSupabase, usuarioId: string, dia: string) {
  try {
    const filas = revisar(
      await supabase.from("mi_dia").select("tarea_id").eq("usuario_id", usuarioId).eq("fecha", dia),
    );
    return new Set(filas.map((f) => f.tarea_id));
  } catch {
    return new Set<string>();
  }
}

async function pendientes(supabase: ClienteSupabase) {
  const leer = async (desde: number) =>
    revisar(
      await supabase
        .from("tareas")
        .select("id, titulo, color, grupo_id, completada, fecha_limite, fijada, posicion, creado_en")
        .eq("completada", false)
        .order("id")
        .range(desde, desde + PAGINA - 1),
    );
  const todas = await leer(0);
  for (let n = todas.length; n === PAGINA; ) {
    const mas = await leer(todas.length);
    todas.push(...mas);
    n = mas.length;
  }
  return todas;
}

export const resumenWidget = definirAccion({
  nombre: "resumen_widget",
  descripcion:
    "Resumen compacto para widgets: tema y acento, listas con sus pendientes, tareas de Hoy y demás " +
    "tareas pendientes, todo en una sola lectura. Es para widgets; para buscar o editar tareas usa buscar_tareas.",
  soloLectura: true,
  soloMcp: true,
  entrada: z.object({}),
  async ejecutar(_a, { supabase, usuarioId }) {
    const prefs = preferencias(supabase, usuarioId).then(async (p) => {
      const dia = diaLocal(p.zona);
      return { ...p, dia, miDia: await idsMiDia(supabase, usuarioId, dia) };
    });
    const [{ zona, apariencia, dia, miDia }, grupos, tareas] = await Promise.all([
      prefs,
      (async () => revisar(await supabase.from("grupos").select("*")) as Grupo[])(),
      pendientes(supabase),
    ]);

    // Listas en el orden del menú lateral: sin archivadas ni secciones
    const porId = new Map(grupos.map((g) => [g.id, g]));
    const arbol = armarArbol(grupos.filter((g) => !g.archivado && g.tipo !== "seccion"));
    const listas: { id: string; nombre: string; color: Color; grupo: string | null; pendientes: number }[] = [];
    const agregar = (n: NodoGrupo, grupo: string | null) => {
      if (n.tipo === "espacio") n.hijos.forEach((h) => agregar(h, n.nombre));
      else listas.push({ id: n.id, nombre: n.nombre, color: n.color, grupo, pendientes: 0 });
    };
    arbol.forEach((n) => agregar(n, null));
    const lista = new Map(listas.map((l) => [l.id, l]));

    // Totales antes de recortar; una sección cuenta en su lista
    const ahora = Date.now();
    let sueltas = 0;
    const todas = [];
    for (const t of ordenar(tareas)) {
      let g = t.grupo_id ? porId.get(t.grupo_id) : undefined;
      if (g?.tipo === "seccion") g = g.padre_id ? porId.get(g.padre_id) : undefined;
      const suLista = g ? lista.get(g.id) : undefined;
      const enMiDia = miDia.has(t.id);
      const esDeHoy = enMiDia || venceHoyOAntes(t, dia, zona);
      if (suLista) suLista.pendientes++;
      else if (!g) sueltas++;
      // Las de listas archivadas solo salen si están en Hoy
      else if (!esDeHoy) continue;
      todas.push({
        esDeHoy,
        fecha: t.fecha_limite,
        tarea: {
          id: t.id,
          titulo: t.titulo.length > LARGO_TITULO ? t.titulo.slice(0, LARGO_TITULO - 1) + "…" : t.titulo,
          color: t.color,
          lista_id: suLista?.id ?? null,
          fecha_limite: t.fecha_limite,
          vencida: t.fecha_limite !== null && Date.parse(t.fecha_limite) < ahora,
          en_hoy: enMiDia,
          fijada: t.fijada,
        },
      });
    }

    // Al recortar, las de Hoy van primero; se respeta el orden de fijadas y posición
    const elegidas = new Set(
      [...todas.filter((t) => t.esDeHoy), ...todas.filter((t) => !t.esDeHoy)].slice(0, LIMITE_TAREAS),
    );
    const incluidas = todas.filter((t) => elegidas.has(t));
    const deHoy = incluidas.filter((t) => t.esDeHoy);
    // Como en la web: primero por fecha límite y después las que solo están en "Mi día"
    const vence = deHoy
      .filter((t) => venceHoyOAntes({ completada: false, fecha_limite: t.fecha }, dia, zona))
      .sort((a, b) => Date.parse(a.fecha!) - Date.parse(b.fecha!));

    return {
      version: 1,
      dia,
      zona_horaria: zona,
      apariencia,
      listas,
      sueltas,
      hoy: juntarHoy(vence.map((t) => t.tarea), deHoy.map((t) => t.tarea)).map((t) => t.id),
      tareas: incluidas.map((t) => t.tarea),
      truncado: incluidas.length < todas.length,
    };
  },
});

/** Fijadas primero, luego por posición (y la más nueva si empatan). */
function ordenar<T extends { fijada: boolean; posicion: number; creado_en: string }>(l: T[]) {
  return [...l].sort(
    (a, b) =>
      Number(b.fijada) - Number(a.fijada) ||
      a.posicion - b.posicion ||
      b.creado_en.localeCompare(a.creado_en),
  );
}
