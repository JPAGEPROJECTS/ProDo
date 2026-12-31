// Definición común de una acción: la usan la UI, el servidor MCP y el chat de Gemini.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "./tipos-db";

/** Esquema de Postgres donde vive ProDo (la base de datos es compartida con otras apps). */
export const ESQUEMA = "prodo" as const;

export type ClienteSupabase = SupabaseClient<Database, typeof ESQUEMA>;

/** Quién está ejecutando la acción. "ia" marca las tareas como creadas por IA. */
export type Origen = "ui" | "ia";

export interface Contexto {
  /** Cliente ya autenticado con el JWT del usuario (nunca la service role). */
  supabase: ClienteSupabase;
  usuarioId: string;
  origen: Origen;
}

export interface Accion<E extends z.ZodType = z.ZodType, S = unknown> {
  nombre: string;
  /** Descripción en español para la IA (se usa igual en MCP y en Gemini). */
  descripcion: string;
  entrada: E;
  /** true si la acción solo lee datos. */
  soloLectura?: boolean;
  /** true si solo se ofrece por MCP (el chat de Gemini no la ve). */
  soloMcp?: boolean;
  /** true si la IA debe confirmar con el usuario antes de ejecutarla. */
  requiereConfirmacion?: boolean;
  ejecutar: (args: z.output<E>, ctx: Contexto) => Promise<S>;
}

export function definirAccion<E extends z.ZodType, S>(accion: Accion<E, S>): Accion<E, S> {
  return accion;
}

/** Error con mensaje legible en español, pensado para mostrarse al usuario o a la IA. */
export class ErrorAccion extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorAccion";
  }
}

type ErrorPg = { message: string; code?: string } | null;
type Respuesta = { data: unknown; error: ErrorPg };

/** Convierte errores de PostgREST en errores legibles y devuelve los datos. */
export function revisar<R extends Respuesta>(r: R): NonNullable<R["data"]> {
  if (r.error) {
    const m = r.error.message ?? "Error desconocido";
    // Solo se sustituyen los textos de Postgres: los 42501 propios ya vienen en español
    if (/row-level security|permission denied/i.test(m)) {
      throw new ErrorAccion("No tienes permiso para hacer eso.");
    }
    throw new ErrorAccion(m);
  }
  return r.data as NonNullable<R["data"]>;
}

/** Igual que revisar, para consultas que pueden no encontrar nada (maybeSingle). */
export function revisarQuiza<R extends Respuesta>(r: R): NonNullable<R["data"]> | null {
  if (r.error) revisar(r);
  return (r.data ?? null) as NonNullable<R["data"]> | null;
}

export const COLORES = [
  "ninguno",
  "rojo",
  "naranja",
  "amarillo",
  "verde",
  "azul",
  "morado",
  "rosado",
  "gris",
] as const;
export type Color = (typeof COLORES)[number];

export const TIPOS_BLOQUE = ["texto", "checkbox", "titulo", "separador"] as const;
export type TipoBloque = (typeof TIPOS_BLOQUE)[number];

export const TIPOS_GRUPO = ["espacio", "proyecto", "lista", "seccion"] as const;
export type TipoGrupo = (typeof TIPOS_GRUPO)[number];
/**
 * Tipos que se pueden elegir (como en Microsoft To Do). "proyecto" queda solo por compatibilidad:
 * la base lo guarda como "lista".
 * - lista: tiene tareas; va en la raíz o dentro de un grupo.
 * - espacio: el "grupo" de To Do, una carpeta que solo contiene listas; siempre en la raíz.
 * - seccion: columna del tablero dentro de una lista.
 */
export const TIPOS_GRUPO_ELEGIBLES = ["lista", "espacio", "seccion"] as const;
export const DESCRIPCION_TIPOS_GRUPO =
  "lista (por defecto): contiene tareas, va en la raíz o dentro de un grupo; " +
  "espacio: un grupo de listas (carpeta), siempre en la raíz y sin tareas propias; " +
  "seccion: columna del tablero dentro de una lista";

export const ROLES = ["lector", "editor"] as const;

// Piezas de esquema reutilizables
export const zId = (que: string) => z.guid().describe(`id (uuid) de ${que}`);
export const zColor = z
  .enum(COLORES)
  .describe(
    "Color de la paleta fija: ninguno, rojo, naranja, amarillo, verde, azul, morado, rosado o gris",
  );
export const zFecha = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), "Fecha inválida")
  .describe("Fecha y hora en ISO 8601, con zona horaria (ej. 2026-12-20T15:00:00-05:00)");

export const zBloqueNuevo = z.object({
  id: z.guid().optional().describe("Opcional: id propio para el bloque (normalmente se omite)"),
  tipo: z.enum(TIPOS_BLOQUE).describe("texto, checkbox, titulo o separador"),
  contenido: z.string().optional().describe("Texto del bloque (vacío para separador)"),
  marcado: z.boolean().optional().describe("Solo checkbox: si ya está marcado"),
  color: zColor.optional(),
  nivel: z.number().int().min(0).max(3).optional().describe("Sangría de 0 a 3"),
});
export type BloqueNuevo = z.infer<typeof zBloqueNuevo>;

/** Fondos que trae la app (archivos en apps/web/public/fondos/<id>.svg). */
export const FONDOS_INCLUIDOS = [
  { id: "amanecer", nombre: "Amanecer" },
  { id: "bosque", nombre: "Bosque" },
  { id: "mar", nombre: "Mar" },
  { id: "dunas", nombre: "Dunas" },
  { id: "montanas", nombre: "Montañas" },
  { id: "cuadricula", nombre: "Cuadrícula" },
  { id: "topografico", nombre: "Topográfico" },
  { id: "confeti", nombre: "Confeti" },
] as const;

export const zFondo = z
  .string()
  .max(500)
  .nullable()
  .describe(
    `Fondo: "incluido:<id>" con id en ${FONDOS_INCLUIDOS.map((f) => f.id).join(", ")}; ` +
      "o la URL de una imagen subida por el usuario; null lo quita.",
  );

export const REPETICIONES = ["diaria", "laborables", "semanal", "mensual", "anual"] as const;
export type Repeticion = (typeof REPETICIONES)[number];
/** Los recordatorios personales además pueden repetirse cada X minutos u horas. */
export const REPETICIONES_RECORDATORIO = ["minutos", "horas", ...REPETICIONES] as const;
export type RepeticionRecordatorio = (typeof REPETICIONES_RECORDATORIO)[number];
export const zRepetir = z
  .enum(REPETICIONES)
  .nullable()
  .describe(
    "Repetición: diaria, laborables (lunes a viernes), semanal, mensual o anual; null deja de repetir. " +
      "Al completarla se crea sola la siguiente con la próxima fecha límite.",
  );
export const zRepetirCada = z
  .number()
  .int()
  .min(1)
  .max(365)
  .describe("Cada cuántos días/semanas/meses/años (por defecto 1; no aplica a laborables)");
