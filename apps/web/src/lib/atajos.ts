// Atajos de teclado globales. La misma lista alimenta los listeners y el panel de ayuda ("?").

export type IdAtajo =
  | "nueva"
  | "buscar"
  | "paleta"
  | "ir-hoy"
  | "ir-proximas"
  | "ir-todas"
  | "ir-compartidas"
  | "ayuda"
  | "cerrar";

export interface Atajo {
  id: IdAtajo;
  /** Secuencia de teclas: ["g", "h"] = G y luego H. "mod+k" = Ctrl/Cmd + K. */
  teclas: string[];
  descripcion: string;
  grupo: "General" | "Navegación";
  /** Funciona aunque el foco esté en un campo de texto. */
  enCampos?: boolean;
}

export const ATAJOS: Atajo[] = [
  { id: "paleta", teclas: ["mod+k"], descripcion: "Abrir la paleta de comandos", grupo: "General", enCampos: true },
  { id: "buscar", teclas: ["/"], descripcion: "Buscar tareas y listas", grupo: "General" },
  { id: "nueva", teclas: ["n"], descripcion: "Nueva tarea", grupo: "General" },
  { id: "ayuda", teclas: ["?"], descripcion: "Ver los atajos de teclado", grupo: "General" },
  { id: "cerrar", teclas: ["Escape"], descripcion: "Cerrar el panel o la tarea abierta", grupo: "General" },
  { id: "ir-hoy", teclas: ["g", "h"], descripcion: "Ir a Hoy", grupo: "Navegación" },
  { id: "ir-proximas", teclas: ["g", "p"], descripcion: "Ir a Próximas", grupo: "Navegación" },
  { id: "ir-todas", teclas: ["g", "t"], descripcion: "Ir a Todas las pendientes", grupo: "Navegación" },
  { id: "ir-compartidas", teclas: ["g", "c"], descripcion: "Ir a Compartidas", grupo: "Navegación" },
];

/** Eventos de ventana para abrir la paleta desde cualquier botón (cabecera, barra lateral…). */
export const EVENTO_ABRIR_PALETA = "prodo:abrir-paleta";

export function abrirPaleta() {
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_PALETA));
}

export const esMac = () =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

/** Texto visible de una tecla: "Ctrl K" / "⌘ K", "G", "Esc". */
export function nombreTecla(t: string) {
  if (t === "mod+k") return esMac() ? "⌘ K" : "Ctrl K";
  if (t === "Escape") return "Esc";
  return t.length === 1 ? t.toUpperCase() : t;
}

/** El foco está en un lugar donde se escribe: ahí no se disparan los atajos de una tecla. */
export function escribiendo(e: KeyboardEvent) {
  const el = (e.target as HTMLElement | null) ?? null;
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const tipo = (el as HTMLInputElement).type;
    return !["checkbox", "radio", "button", "submit", "range", "color"].includes(tipo);
  }
  return false;
}

/** Normaliza el evento a la notación de ATAJOS (null si es una tecla modificadora sola). */
export function teclaDeEvento(e: KeyboardEvent): string | null {
  if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return null;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") return "mod+k";
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === "Escape") return "Escape";
  return e.key.length === 1 ? e.key.toLowerCase() : null;
}
