import { ErrorAccion, revisarQuiza, type ClienteSupabase } from "./definicion";

export function nuevoId(): string {
  return globalThis.crypto.randomUUID();
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Acepta un correo o un id de usuario y devuelve el id del perfil. */
export async function resolverUsuario(supabase: ClienteSupabase, quien: string): Promise<string> {
  const valor = quien.trim();
  if (ES_UUID.test(valor)) return valor;
  // "@usuario" o un nombre de usuario sin @ (si no parece correo)
  if (valor.startsWith("@") || !valor.includes("@")) {
    const usuario = valor.replace(/^@/, "").toLowerCase();
    const perfil = revisarQuiza(
      await supabase.from("perfiles").select("id").eq("usuario", usuario).maybeSingle(),
    );
    if (!perfil) throw new ErrorAccion(`No hay ningún usuario @${usuario}.`);
    return perfil.id;
  }
  const perfil = revisarQuiza(
    await supabase.from("perfiles").select("id").eq("correo", valor.toLowerCase()).maybeSingle(),
  );
  if (!perfil) {
    throw new ErrorAccion(`No hay ningún usuario registrado con el correo ${valor}.`);
  }
  return perfil.id;
}

/** Escapa un texto para usarlo dentro de un filtro ilike de PostgREST. */
export function patronIlike(texto: string): string {
  return `%${texto.replace(/[%_\\]/g, (c) => "\\" + c).replace(/[,()]/g, " ")}%`;
}

/**
 * Día calendario (AAAA-MM-DD) en una zona horaria; sin zona, el del equipo.
 * Lo usa "Mi día": la fecha es el día local de la persona, no el de UTC.
 */
export function diaLocal(zona?: string | null, cuando: Date = new Date()): string {
  if (zona) {
    try {
      // en-CA da el formato AAAA-MM-DD
      return new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(cuando);
    } catch {
      // zona inválida: se usa la del equipo
    }
  }
  const p = (n: number) => String(n).padStart(2, "0");
  return `${cuando.getFullYear()}-${p(cuando.getMonth() + 1)}-${p(cuando.getDate())}`;
}
