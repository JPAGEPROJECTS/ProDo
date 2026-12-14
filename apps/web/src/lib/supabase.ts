import { createClient } from "@supabase/supabase-js";
import type { ClienteSupabase, Database } from "@prodo/core";
import { leerConfig } from "./config";

let cliente: ClienteSupabase | null = null;

/** Cliente del navegador: usa la clave anon y la sesión del usuario (RLS aplica siempre). */
export function supabase(): ClienteSupabase {
  if (cliente) return cliente;
  const c = leerConfig();
  if (!c) throw new Error("Falta configurar el servidor");
  cliente = createClient<Database>(c.supabaseUrl, c.supabaseAnonKey, {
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
