import { z } from "zod";
import {
  definirAccion,
  ErrorAccion,
  revisar,
  revisarQuiza,
  ROLES,
  zColor,
  zId,
} from "../definicion";
import { resolverUsuario } from "../utiles";

const zDestino = {
  grupo_id: zId("el grupo a compartir (incluye todo lo que tiene adentro)").optional(),
  tarea_id: zId("la tarea a compartir").optional(),
};

function revisarDestino(a: { grupo_id?: string; tarea_id?: string }) {
  if (!a.grupo_id === !a.tarea_id) {
    throw new ErrorAccion("Indica grupo_id o tarea_id (solo uno).");
  }
}

export const compartir = definirAccion({
  nombre: "compartir",
  descripcion:
    "Comparte un grupo (con todo su contenido) o una tarea con otra persona registrada, por correo o @usuario, como lector o editor. " +
    "Solo el dueño puede compartir. Si ya estaba compartido, cambia el rol.",
  entrada: z.object({
    ...zDestino,
    correo: z.string().describe("Correo, @usuario o id de la persona"),
    rol: z.enum(ROLES).optional().describe("lector o editor (por defecto editor)"),
  }),
  async ejecutar(a, { supabase }) {
    revisarDestino(a);
    const usuario_id = await resolverUsuario(supabase, a.correo);
    const fila = {
      grupo_id: a.grupo_id ?? null,
      tarea_id: a.tarea_id ?? null,
      usuario_id,
      rol: a.rol ?? ("editor" as const),
    };
    // ¿Ya existe? Entonces solo cambia el rol (no se vuelve a notificar)
    let q = supabase.from("compartidos").select("id").eq("usuario_id", usuario_id);
    q = a.grupo_id ? q.eq("grupo_id", a.grupo_id) : q.eq("tarea_id", a.tarea_id!);
    const previo = revisarQuiza(await q.maybeSingle());
    if (previo) {
      revisar(await supabase.from("compartidos").update({ rol: fila.rol }).eq("id", previo.id));
    } else {
      revisar(await supabase.from("compartidos").insert(fila));
    }
    return { ...fila, actualizado: Boolean(previo) };
  },
});

export const dejarDeCompartir = definirAccion({
  nombre: "dejar_de_compartir",
  descripcion:
    "Quita el acceso de una persona a un grupo o tarea compartida. Solo el dueño puede. " +
    "IMPORTANTE: confirma con el usuario antes de llamarla.",
  requiereConfirmacion: true,
  entrada: z.object({
    ...zDestino,
    correo: z.string().describe("Correo, @usuario o id de la persona"),
  }),
  async ejecutar(a, { supabase }) {
    revisarDestino(a);
    const usuario_id = await resolverUsuario(supabase, a.correo);
    let q = supabase.from("compartidos").delete().eq("usuario_id", usuario_id);
    q = a.grupo_id ? q.eq("grupo_id", a.grupo_id) : q.eq("tarea_id", a.tarea_id!);
    const r = revisar(await q.select("id"));
    if (r.length === 0)
      throw new ErrorAccion("No estaba compartido con esa persona, o no eres el dueño.");
    return { quitado: usuario_id };
  },
});

export const verCompartidos = definirAccion({
  nombre: "ver_compartidos",
  descripcion: "Lista con quién está compartido un grupo o una tarea, con su rol.",
  soloLectura: true,
  entrada: z.object(zDestino),
  async ejecutar(a, { supabase }) {
    revisarDestino(a);
    let q = supabase.from("compartidos").select("id, rol, usuario_id, compartido_en");
    q = a.grupo_id ? q.eq("grupo_id", a.grupo_id) : q.eq("tarea_id", a.tarea_id!);
    const filas = revisar(await q);
    if (filas.length === 0) return [];
    const perfiles = revisar(
      await supabase
        .from("perfiles")
        .select("id, correo, nombre")
        .in(
          "id",
          filas.map((f) => f.usuario_id),
        ),
    );
    const porId = new Map(perfiles.map((p) => [p.id, p]));
    return filas.map((f) => ({ ...f, perfil: porId.get(f.usuario_id) ?? null }));
  },
});

// ---------- Etiquetas ----------

export const listarEtiquetas = definirAccion({
  nombre: "listar_etiquetas",
  descripcion: "Lista las etiquetas personales del usuario.",
  soloLectura: true,
  entrada: z.object({}),
  async ejecutar(_a, { supabase }) {
    return revisar(await supabase.from("etiquetas").select("*").order("nombre"));
  },
});

export const etiquetarTarea = definirAccion({
  nombre: "etiquetar_tarea",
  descripcion:
    "Pone una etiqueta personal a una tarea. Si la etiqueta (por nombre) no existe, la crea con el color indicado.",
  entrada: z.object({
    tarea_id: zId("la tarea"),
    etiqueta: z.string().min(1).describe("Nombre de la etiqueta, sin #"),
    color: zColor.optional().describe("Color si hay que crear la etiqueta"),
  }),
  async ejecutar({ tarea_id, etiqueta, color }, { supabase, usuarioId }) {
    const nombre = etiqueta.replace(/^#/, "").trim();
    let e = revisarQuiza(
      await supabase.from("etiquetas").select("*").eq("nombre", nombre).maybeSingle(),
    );
    if (!e) {
      e = revisar(
        await supabase
          .from("etiquetas")
          .insert({ dueno_id: usuarioId, nombre, color: color ?? "ninguno" })
          .select("*")
          .single(),
      );
    }
    revisar(
      await supabase
        .from("tarea_etiquetas")
        .upsert(
          { tarea_id, etiqueta_id: e.id },
          { onConflict: "tarea_id,etiqueta_id", ignoreDuplicates: true },
        ),
    );
    return { tarea_id, etiqueta: e };
  },
});

export const quitarEtiqueta = definirAccion({
  nombre: "quitar_etiqueta",
  descripcion: "Quita una etiqueta (por nombre o id) de una tarea. La etiqueta sigue existiendo.",
  entrada: z.object({
    tarea_id: zId("la tarea"),
    etiqueta: z.string().min(1).describe("Nombre o id de la etiqueta"),
  }),
  async ejecutar({ tarea_id, etiqueta }, { supabase }) {
    const valor = etiqueta.replace(/^#/, "").trim();
    const e = revisarQuiza(
      await supabase
        .from("etiquetas")
        .select("id")
        .eq(/^[0-9a-f-]{36}$/i.test(valor) ? "id" : "nombre", valor)
        .maybeSingle(),
    );
    if (!e) throw new ErrorAccion("No tienes una etiqueta con ese nombre.");
    revisar(
      await supabase
        .from("tarea_etiquetas")
        .delete()
        .eq("tarea_id", tarea_id)
        .eq("etiqueta_id", e.id),
    );
    return { tarea_id, quitada: e.id };
  },
});
