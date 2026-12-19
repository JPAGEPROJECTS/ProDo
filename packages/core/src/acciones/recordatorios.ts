import { z } from "zod";
import { misRecordatorios, type Recordatorio } from "../consultas";
import {
  definirAccion,
  ErrorAccion,
  revisar,
  REPETICIONES_RECORDATORIO,
  zFecha,
  zId,
} from "../definicion";

const zRepetirRecordatorio = z
  .enum(REPETICIONES_RECORDATORIO)
  .nullable()
  .describe(
    "Repetir el recordatorio: minutos (cada X minutos), horas (cada X horas), diaria, laborables " +
      "(lunes a viernes), semanal, mensual o anual; " +
      "null = suena una sola vez. Deja de sonar cuando la tarea se completa.",
  );
const zCada = z.number().int().min(1).max(365).describe("Cada cuántos minutos/horas/días/semanas/meses/años (por defecto 1)");
const zVeces = z
  .number()
  .int()
  .min(1)
  .max(999)
  .nullable()
  .describe("Cuántas veces suena en total (null = siempre, hasta completar la tarea)");
const zHasta = zFecha.nullable().describe("No vuelve a sonar después de esta fecha (null = sin límite)");
const zPantallaCompleta = z
  .boolean()
  .describe("En el teléfono Android, mostrarlo a pantalla completa con sonido de alarma (por defecto, lo que diga el perfil)");

export const ponerRecordatorio = definirAccion({
  nombre: "poner_recordatorio",
  descripcion:
    "Agrega un recordatorio personal a una tarea (se pueden poner varios por tarea). Solo le suena al usuario. " +
    "Puede repetirse (por ejemplo, cada 5 minutos, cada 2 horas o todos los días a las 8:00), siempre, un número de veces o hasta una fecha, y salir a pantalla completa en el teléfono.",
  entrada: z.object({
    id: z.uuid().optional().describe("Id propio (opcional; lo usa la app sin conexión)"),
    tarea_id: zId("la tarea"),
    cuando: zFecha.describe("Cuándo suena la primera vez (ISO 8601)"),
    repetir: zRepetirRecordatorio.optional(),
    repetir_cada: zCada.optional(),
    repetir_veces: zVeces.optional(),
    repetir_hasta: zHasta.optional(),
    pantalla_completa: zPantallaCompleta.optional(),
  }),
  async ejecutar(a, { supabase, usuarioId }) {
    let pantalla = a.pantalla_completa;
    if (pantalla === undefined) {
      const { data } = await supabase
        .from("perfiles")
        .select("recordatorio_pantalla_completa")
        .eq("id", usuarioId)
        .maybeSingle();
      pantalla = data?.recordatorio_pantalla_completa ?? true;
    }
    return revisar(
      await supabase
        .from("recordatorios")
        .insert({
          ...(a.id ? { id: a.id } : {}),
          tarea_id: a.tarea_id,
          usuario_id: usuarioId,
          cuando: new Date(a.cuando).toISOString(),
          repetir: a.repetir ?? null,
          repetir_cada: a.repetir_cada ?? 1,
          repetir_veces: a.repetir ? (a.repetir_veces ?? null) : null,
          repetir_hasta: a.repetir && a.repetir_hasta ? new Date(a.repetir_hasta).toISOString() : null,
          pantalla_completa: pantalla,
        })
        .select("*")
        .single(),
    );
  },
});

export const listarRecordatorios = definirAccion({
  nombre: "listar_recordatorios",
  descripcion:
    "Lista los recordatorios personales del usuario: los de una tarea (tarea_id) o todos los que aún van a sonar.",
  entrada: z.object({ tarea_id: zId("la tarea").optional() }),
  async ejecutar({ tarea_id }, { supabase }) {
    return misRecordatorios(supabase, tarea_id);
  },
});

export const editarRecordatorio = definirAccion({
  nombre: "editar_recordatorio",
  descripcion:
    "Cambia la hora, la repetición (cada cuánto, cuántas veces o hasta cuándo) o el modo pantalla completa de un recordatorio personal por id.",
  entrada: z.object({
    id: zId("el recordatorio"),
    cuando: zFecha.optional(),
    repetir: zRepetirRecordatorio.optional(),
    repetir_cada: zCada.optional(),
    repetir_veces: zVeces.optional(),
    repetir_hasta: zHasta.optional(),
    pantalla_completa: zPantallaCompleta.optional(),
  }),
  async ejecutar({ id, ...c }, { supabase }) {
    const cambios: Partial<Recordatorio> = {};
    if (c.cuando) cambios.cuando = new Date(c.cuando).toISOString();
    if (c.repetir !== undefined) cambios.repetir = c.repetir;
    if (c.repetir_cada !== undefined) cambios.repetir_cada = c.repetir_cada;
    if (c.repetir_veces !== undefined) cambios.repetir_veces = c.repetir_veces;
    if (c.repetir_hasta !== undefined)
      cambios.repetir_hasta = c.repetir_hasta ? new Date(c.repetir_hasta).toISOString() : null;
    // Al cambiar la repetición se reinicia la cuenta de veces
    if (c.repetir !== undefined || c.repetir_veces !== undefined) cambios.sonado = 0;
    if (c.pantalla_completa !== undefined) cambios.pantalla_completa = c.pantalla_completa;
    const r = revisar(await supabase.from("recordatorios").update(cambios).eq("id", id).select("*"));
    if (r.length === 0) throw new ErrorAccion("No encontré ese recordatorio.");
    return r[0];
  },
});

export const quitarRecordatorio = definirAccion({
  nombre: "quitar_recordatorio",
  descripcion: "Quita un recordatorio personal por id (la tarea no cambia).",
  entrada: z.object({ id: zId("el recordatorio") }),
  async ejecutar({ id }, { supabase }) {
    const r = revisar(await supabase.from("recordatorios").delete().eq("id", id).select("id"));
    if (r.length === 0) throw new ErrorAccion("No encontré ese recordatorio.");
    return { quitado: id };
  },
});
