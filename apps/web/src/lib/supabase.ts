import { createClient } from "@supabase/supabase-js";
import { ESQUEMA, type ClienteSupabase, type Database } from "@prodo/core";
import { leerConfig } from "./config";

let cliente: ClienteSupabase | null = null;

/** Cliente del navegador: usa la clave anon y la sesión del usuario (RLS aplica siempre). */
export function supabase(): ClienteSupabase {
  if (cliente) return cliente;
  const c = leerConfig();
  if (!c) throw new Error("Falta configurar el servidor");
  cliente = createClient<Database, typeof ESQUEMA>(c.supabaseUrl, c.supabaseAnonKey, {
    db: { schema: ESQUEMA },
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cliente;
}

export function reiniciarCliente() {
  cliente = null;
}
