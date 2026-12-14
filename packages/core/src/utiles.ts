import { ErrorAccion, revisar, revisarQuiza, type ClienteSupabase } from "./definicion";

export function nuevoId(): string {
  return globalThis.crypto.randomUUID();
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Acepta un correo o un id de usuario y devuelve el id del perfil. */
export async function resolverUsuario(supabase: ClienteSupabase, quien: string): Promise<string> {
  const valor = quien.trim();
  if (ES_UUID.test(valor)) return valor;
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
