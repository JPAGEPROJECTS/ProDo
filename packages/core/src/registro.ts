// Registro único de acciones y exportación a MCP y a Gemini desde la misma definición.
import { z } from "zod";
import type { Accion, Contexto } from "./definicion";
import { ErrorAccion } from "./definicion";
import * as grupos from "./acciones/grupos";
import * as tareas from "./acciones/tareas";
import * as bloques from "./acciones/bloques";
import * as compartir from "./acciones/compartir";
import * as plantillas from "./acciones/plantillas";
import * as recordatorios from "./acciones/recordatorios";

export const ACCIONES = [
  grupos.listarGrupos,
  grupos.crearGrupo,
  grupos.editarGrupo,
  grupos.archivarGrupo,
  grupos.borrarGrupo,
  tareas.buscarTareas,
  tareas.verTarea,
  tareas.crearTarea,
  tareas.editarTarea,
  tareas.completarTarea,
  tareas.ponerEnHoy,
  tareas.borrarTarea,
  tareas.moverTarea,
  tareas.asignarTarea,
  bloques.agregarBloques,
  bloques.editarBloque,
  bloques.marcarCheckbox,
  bloques.reordenarBloques,
  bloques.borrarBloque,
  compartir.compartir,
  compartir.dejarDeCompartir,
  compartir.verCompartidos,
  compartir.listarEtiquetas,
  compartir.etiquetarTarea,
  compartir.quitarEtiqueta,
  plantillas.listarPlantillas,
  plantillas.guardarPlantilla,
  plantillas.crearDesdePlantilla,
  plantillas.borrarPlantilla,
  recordatorios.ponerRecordatorio,
  recordatorios.listarRecordatorios,
  recordatorios.editarRecordatorio,
  recordatorios.quitarRecordatorio,
] as unknown as Accion[];

export const ACCIONES_POR_NOMBRE: ReadonlyMap<string, Accion> = new Map(
  ACCIONES.map((a) => [a.nombre, a]),
);

/** Reglas generales que se le dan a cualquier IA (MCP y Gemini). */
export const INSTRUCCIONES_IA = [
  "Eres el asistente de ProDo, una app de tareas colaborativa. Responde en español, breve y claro.",
  "Antes de editar o borrar algo, resuélvelo por id. Si el usuario da un nombre, búscalo primero (buscar_tareas o listar_grupos); si hay varias coincidencias, pregunta cuál.",
  "Antes de borrar una tarea o un grupo, o de dejar de compartir, confirma explícitamente con el usuario.",
  "Las tareas van en listas; las listas pueden ir dentro de grupos (tipo espacio), como en Microsoft To Do. Si piden crear una lista, usa crear_grupo con tipo lista; si piden un grupo o carpeta de listas, tipo espacio.",
  "Usa solo los colores de la paleta: ninguno, rojo, naranja, amarillo, verde, azul, morado, rosado, gris.",
  "Las fechas van en ISO 8601 con zona horaria.",
  "Si el usuario quiere trabajar hoy en una tarea (\"ponla en Hoy\", \"la hago hoy\"), usa poner_en_hoy: no cambia la fecha límite. Cambia fecha_limite solo si pide cambiar la fecha.",
  "Para \"recuérdame\" o \"avísame\" usa poner_recordatorio (se pueden poner varios por tarea y repetirse); si la tarea no existe, créala primero. Pon pantalla_completa: true si pide una alarma o que suene fuerte.",
].join("\n");

/** Valida los argumentos con Zod y ejecuta la acción. */
export async function ejecutarAccion(
  nombre: string,
  args: unknown,
  ctx: Contexto,
): Promise<unknown> {
  const accion = ACCIONES_POR_NOMBRE.get(nombre);
  if (!accion) throw new ErrorAccion(`No existe la acción ${nombre}.`);
  const r = accion.entrada.safeParse(args ?? {});
  if (!r.success) {
    throw new ErrorAccion(`Argumentos inválidos para ${nombre}: ${z.prettifyError(r.error)}`);
  }
  return accion.ejecutar(r.data, ctx);
}

/** JSON Schema (draft 2020-12 simplificado) de la entrada de una acción. */
export function esquemaJson(accion: Accion): Record<string, unknown> {
  const { $schema: _omitido, ...resto } = z.toJSONSchema(accion.entrada, {
    target: "draft-2020-12",
    unrepresentable: "any",
    io: "input",
  }) as Record<string, unknown>;
  return resto;
}

function descripcionCompleta(a: Accion): string {
  return a.requiereConfirmacion && !a.descripcion.includes("confirma")
    ? `${a.descripcion} Confirma con el usuario antes de llamarla.`
    : a.descripcion;
}

/** Herramientas en el formato de tools/list de MCP. */
export function herramientasMcp() {
  return ACCIONES.map((a) => ({
    name: a.nombre,
    description: descripcionCompleta(a),
    inputSchema: { type: "object", ...esquemaJson(a) } as {
      type: "object";
      properties?: Record<string, unknown>;
      [k: string]: unknown;
    },
    annotations: {
      readOnlyHint: Boolean(a.soloLectura),
      destructiveHint: Boolean(a.requiereConfirmacion),
    },
  }));
}

/** functionDeclarations de Gemini (usa parametersJsonSchema). */
export function functionDeclarationsGemini() {
  return ACCIONES.map((a) => ({
    name: a.nombre,
    description: descripcionCompleta(a),
    parametersJsonSchema: esquemaJson(a),
  }));
}
