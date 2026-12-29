// Cuentas vinculadas (solo MCP): decide en qué cuenta se ejecuta cada llamada.
// No hay cuenta activa ni estado entre peticiones: cada llamada la valida la base de datos
// (cuentas_mcp, abrir_actuacion y prodo.uid()).
import { z } from "zod";
import { ErrorAccion, revisar, type ClienteSupabase, type Contexto } from "./definicion";
import { ACCIONES_POR_NOMBRE, ejecutarAccion, HERRAMIENTA_LISTAR_CUENTAS } from "./registro";

export interface CuentaMcp {
  alias: string;
  propia: boolean;
}

type RespuestaRpc = { data: unknown; error: { message: string; code?: string } | null };

/** RPC de cuentas vinculadas, sin depender de los tipos generados. */
async function rpc(supabase: ClienteSupabase, funcion: string, args?: Record<string, unknown>) {
  const llamar = supabase.rpc.bind(supabase) as unknown as (
    f: string,
    a?: Record<string, unknown>,
  ) => PromiseLike<RespuestaRpc>;
  return revisar(await llamar(funcion, args));
}

export async function cuentasMcp(supabase: ClienteSupabase): Promise<CuentaMcp[]> {
  const filas = (await rpc(supabase, "cuentas_mcp")) as CuentaMcp[] | null;
  return (filas ?? []).map(({ alias, propia }) => ({ alias, propia }));
}

const listaAlias = (cuentas: CuentaMcp[]) =>
  cuentas.map((c) => `"${c.alias}"${c.propia ? " (la propia)" : ""}`).join(", ");

type TablaConId = "tareas" | "grupos" | "bloques" | "etiquetas" | "plantillas" | "recordatorios";

// El parámetro "id" nombra cosas distintas según la herramienta.
// No están las que crean (crear_tarea, crear_grupo, poner_recordatorio): ahí el id es nuevo.
const TABLA_DE_ID: Record<string, TablaConId> = {
  editar_grupo: "grupos",
  archivar_grupo: "grupos",
  borrar_grupo: "grupos",
  ver_tarea: "tareas",
  editar_tarea: "tareas",
  completar_tarea: "tareas",
  poner_en_hoy: "tareas",
  borrar_tarea: "tareas",
  mover_tarea: "tareas",
  editar_bloque: "bloques",
  marcar_checkbox: "bloques",
  borrar_bloque: "bloques",
  borrar_plantilla: "plantillas",
  editar_recordatorio: "recordatorios",
  quitar_recordatorio: "recordatorios",
};

const TABLA_DE_CAMPO: Record<string, TablaConId> = {
  tarea_id: "tareas",
  grupo_id: "grupos",
  padre_id: "grupos",
  plantilla_id: "plantillas",
  despues_de: "bloques",
  ids: "bloques", // reordenar_bloques
  etiqueta: "etiquetas", // solo cuando viene un id en vez del nombre
};

const NOMBRE_TABLA: Record<TablaConId, string> = {
  tareas: "la tarea",
  grupos: "la lista o el grupo",
  bloques: "el bloque",
  etiquetas: "la etiqueta",
  plantillas: "la plantilla",
  recordatorios: "el recordatorio",
};

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Comprueba que cada id recibido sea visible para la cuenta del contexto. Sin esto, algunas
 * acciones (archivar, reordenar, quitar de Hoy) responderían "hecho" sin haber cambiado nada.
 */
async function verificarIds(nombre: string, args: Record<string, unknown>, supabase: ClienteSupabase) {
  const porTabla = new Map<TablaConId, Set<string>>();
  for (const [campo, valor] of Object.entries(args)) {
    const tabla = campo === "id" ? TABLA_DE_ID[nombre] : TABLA_DE_CAMPO[campo];
    if (!tabla) continue;
    for (const v of Array.isArray(valor) ? valor : [valor]) {
      if (typeof v !== "string") continue;
      const id = v.replace(/^#/, "").trim().toLowerCase();
      if (!ES_UUID.test(id)) continue;
      porTabla.set(tabla, (porTabla.get(tabla) ?? new Set()).add(id));
    }
  }
  for (const [tabla, ids] of porTabla) {
    const columna = tabla === "plantillas" || tabla === "etiquetas" ? "id, dueno_id" : "id";
    const filas = revisar(
      await supabase
        .from(tabla)
        .select(columna)
        .in("id", [...ids]),
    ) as unknown as { id: string }[];
    if (filas.length < ids.size) {
      throw new ErrorAccion(`No encontré ${NOMBRE_TABLA[tabla]} en esa cuenta.`);
    }
  }
}

export interface ResultadoMcp {
  /** Alias de la cuenta en la que se actuó; solo si el usuario tiene cuentas vinculadas. */
  cuenta?: string;
  resultado: unknown;
}

/** Error de una acción que ya se había dirigido a una cuenta concreta. */
function enCuenta(alias: string, e: unknown) {
  return new ErrorAccion(`Cuenta "${alias}": ${(e as Error).message}`);
}

/**
 * Ejecuta una herramienta del MCP en la cuenta pedida con `cuenta`.
 * `clienteDeActuacion` crea un cliente nuevo, para esta sola llamada, con la cabecera de actuación.
 */
export async function ejecutarEnCuenta(
  nombre: string,
  args: Record<string, unknown>,
  ctx: Contexto,
  clienteDeActuacion: (actuacion: string) => ClienteSupabase,
): Promise<ResultadoMcp> {
  const { cuenta, ...resto } = args;
  if (nombre === HERRAMIENTA_LISTAR_CUENTAS) {
    return { resultado: await cuentasMcp(ctx.supabase) };
  }
  const accion = ACCIONES_POR_NOMBRE.get(nombre);
  if (!accion) throw new ErrorAccion(`No existe la acción ${nombre}.`);
  if (cuenta != null && typeof cuenta !== "string") {
    throw new ErrorAccion("El parámetro cuenta debe ser un alias (texto).");
  }
  const pedida = cuenta?.trim() ?? "";

  const cuentas = await cuentasMcp(ctx.supabase);
  const hayVinculos = cuentas.some((c) => !c.propia);
  if (!pedida) {
    if (hayVinculos) {
      throw new ErrorAccion(
        `No se ejecutó nada: falta indicar la cuenta. Cuentas disponibles: ${listaAlias(cuentas)}. ` +
          "Pregunta al usuario en cuál actuar y repite la llamada con el parámetro cuenta.",
      );
    }
    return { resultado: await ejecutarAccion(nombre, resto, ctx) };
  }

  const coinciden = cuentas.filter((c) => c.alias.toLowerCase() === pedida.toLowerCase());
  const [elegida] = coinciden;
  if (!elegida) {
    throw new ErrorAccion(
      `No se ejecutó nada: no tienes ninguna cuenta con el alias "${pedida}". ` +
        `Cuentas disponibles: ${listaAlias(cuentas)}.`,
    );
  }
  if (coinciden.length > 1) {
    throw new ErrorAccion(
      `No se ejecutó nada: el alias "${pedida}" es ambiguo. Cámbialo en Ajustes, en la app.`,
    );
  }

  // Antes de abrir la actuación, para no registrar intentos con argumentos inválidos
  const validos = accion.entrada.safeParse(resto);
  if (!validos.success) {
    throw new ErrorAccion(`Argumentos inválidos para ${nombre}: ${z.prettifyError(validos.error)}`);
  }

  // La cuenta propia no necesita actuación: sigue funcionando aunque se apague abrir_actuacion
  let destino = ctx;
  if (!elegida.propia) {
    // La base valida el vínculo y registra la actuación
    const actuacion = (await rpc(ctx.supabase, "abrir_actuacion", {
      p_alias: elegida.alias,
      p_herramienta: nombre,
    })) as string | null;
    const supabase = actuacion ? clienteDeActuacion(actuacion) : null;
    const usuarioId = supabase ? ((await rpc(supabase, "uid")) as string | null) : null;
    if (!supabase || !usuarioId || usuarioId === ctx.usuarioId) {
      throw new ErrorAccion("No se ejecutó nada: no pude entrar a esa cuenta.");
    }
    destino = { ...ctx, supabase, usuarioId };
  }

  if (!hayVinculos) return { resultado: await ejecutarAccion(nombre, resto, destino) };

  try {
    await verificarIds(nombre, validos.data as Record<string, unknown>, destino.supabase);
    return { cuenta: elegida.alias, resultado: await ejecutarAccion(nombre, resto, destino) };
  } catch (e) {
    throw enCuenta(elegida.alias, e);
  }
}
