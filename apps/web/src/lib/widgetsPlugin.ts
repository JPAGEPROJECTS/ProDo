// Puente con el plugin nativo ProdoWidgets (solo APK). Va aparte para que sesion.tsx pueda limpiar
// los widgets sin crear un ciclo de imports con widgets.ts.
import { registerPlugin } from "@capacitor/core";
import { esNativo } from "./plataforma";

export const ProdoWidgets = registerPlugin<{
  guardar(o: { datos: string }): Promise<void>;
  sesion(o: { datos: string }): Promise<void>;
  pendientes(): Promise<{ marcas: string }>;
  confirmar(o: { bloque: string; ts: number }): Promise<void>;
  limpiar(): Promise<void>;
}>("ProdoWidgets");

/** Al cerrar sesión los widgets no deben seguir mostrando las tareas. */
export function limpiarWidgets() {
  if (esNativo()) ProdoWidgets.limpiar().catch(() => {});
}
