// Configuración del servidor. En la web viene de las variables NEXT_PUBLIC_*.
// En el APK, si no se compiló con ellas, el usuario puede escribirlas una vez (se guardan en el equipo).
export interface ConfigServidor {
  supabaseUrl: string;
  supabaseAnonKey: string;
  /** Base para /api/chat. Vacío = mismo origen (web). */
  apiUrl: string;
}

const CLAVE = "prodo-config";

export function leerConfig(): ConfigServidor | null {
  const desdeEnv: ConfigServidor = {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "",
  };
  if (typeof window !== "undefined") {
    try {
      const guardada = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as ConfigServidor | null;
      if (guardada?.supabaseUrl && guardada.supabaseAnonKey) return guardada;
    } catch {
      /* configuración corrupta: se ignora */
    }
  }
  return desdeEnv.supabaseUrl && desdeEnv.supabaseAnonKey ? desdeEnv : null;
}

export function guardarConfig(c: ConfigServidor | null) {
  if (c) localStorage.setItem(CLAVE, JSON.stringify(c));
  else localStorage.removeItem(CLAVE);
}

export function urlApi(ruta: string): string {
  const base = (leerConfig()?.apiUrl ?? "").replace(/\/$/, "");
  return base + ruta;
}
