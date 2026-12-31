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
import * as widget from "./acciones/widget";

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
  widget.resumenWidget,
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

/** Solo MCP: el chat de Gemini actúa siempre en la cuenta de quien lo usa. */
export const INSTRUCCIONES_MCP = [
  INSTRUCCIONES_IA,
  "El usuario puede tener cuentas vinculadas (por ejemplo, la de su pareja). Si las tiene, todas las herramientas necesitan el parámetro cuenta con el alias: usa la cuenta que diga el usuario o las instrucciones del Proyecto; si no está claro, pregunta. Los alias salen de listar_cuentas. Nunca elijas ni cambies de cuenta por tu cuenta, ni reintentes en otra si algo falla.",
  "Los id son de una cuenta: usa la misma cuenta para buscarlos y para actuar sobre ellos.",
  "Si hay cuentas vinculadas, di en qué cuenta actuaste y, al confirmar antes de borrar o compartir, menciona la cuenta.",
].join("\n");

export const HERRAMIENTA_LISTAR_CUENTAS = "listar_cuentas";

const PARAMETRO_CUENTA = {
  type: "string",
  description:
    "Alias de la cuenta donde actuar (ver listar_cuentas). Obligatorio si hay cuentas vinculadas; " +
    "usa la que diga el usuario o las instrucciones del Proyecto y pregunta si no está claro.",
};

/** Herramientas que piden confirmar (o que comparten): la confirmación debe nombrar la cuenta. */
const MENCIONAR_CUENTA = " Si hay cuentas vinculadas, menciona en cuál al confirmar.";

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
  const acciones = ACCIONES.map((a) => {
    const esquema = esquemaJson(a);
    return {
      name: a.nombre,
      description:
        a.requiereConfirmacion || a.nombre === "compartir"
          ? descripcionCompleta(a) + MENCIONAR_CUENTA
          : descripcionCompleta(a),
      inputSchema: {
        type: "object",
        ...esquema,
        properties: {
          ...(esquema.properties as Record<string, unknown> | undefined),
          cuenta: PARAMETRO_CUENTA,
        },
      } as {
        type: "object";
        properties?: Record<string, unknown>;
        [k: string]: unknown;
      },
      annotations: {
        readOnlyHint: Boolean(a.soloLectura),
        destructiveHint: Boolean(a.requiereConfirmacion),
        // Repetirla no cambia nada más (ver acciones/tareas.ts)
        ...(a.nombre === "completar_tarea" && { idempotentHint: true }),
      },
    };
  });
  return [
    {
      name: HERRAMIENTA_LISTAR_CUENTAS,
      description:
        "Lista los alias de las cuentas de ProDo en las que puede actuar el usuario e indica cuál es la propia. " +
        "No cambia de cuenta: el alias se pasa en el parámetro cuenta de cada herramienta.",
      inputSchema: { type: "object" as const, properties: {} },
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    ...acciones,
  ];
}

/** functionDeclarations de Gemini (usa parametersJsonSchema). */
export function functionDeclarationsGemini() {
  return ACCIONES.filter((a) => !a.soloMcp).map((a) => ({
    name: a.nombre,
    description: descripcionCompleta(a),
    parametersJsonSchema: esquemaJson(a),
  }));
}
