// Estadísticas de progreso: funciones puras sobre las tareas (de la caché o de la consulta
// propia de la vista) y las sesiones de enfoque guardadas en el equipo. Sin React ni red.

/** Lo mínimo de una tarea que necesitan las estadísticas. */
export interface TareaStats {
  id: string;
  titulo: string;
  grupo_id: string | null;
  completada: boolean;
  completada_en: string | null;
  completada_por: string | null;
  fecha_limite: string | null;
  dueno_id: string;
  asignado_a: string | null;
  actualizado_en?: string | null;
}

export interface SesionEnfoque {
  tareaId: string;
  titulo: string;
  minutos: number;
  /** ISO de cuando terminó la sesión */
  fin: string;
}

export interface Dia {
  /** AAAA-MM-DD en hora local */
  clave: string;
  fecha: Date;
  valor: number;
}

const DIA_MS = 86_400_000;

/** AAAA-MM-DD en la hora local del equipo. */
export function claveDia(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function inicioDia(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** Lunes de la semana de `d`, a las 00:00. */
export function inicioSemana(d: Date) {
  const x = inicioDia(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export function inicioMes(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Momento en que se completó (si no lo trae, la última edición: pasa con las completadas sin conexión). */
export function momentoCompletada(t: TareaStats): Date | null {
  if (!t.completada) return null;
  const iso = t.completada_en ?? t.actualizado_en ?? null;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** ¿La completó esta persona? (en las compartidas, solo cuenta si fue ella) */
export function completadaPorMi(t: TareaStats, uid: string) {
  if (!t.completada) return false;
  if (t.completada_por) return t.completada_por === uid;
  return t.dueno_id === uid || t.asignado_a === uid;
}

/** Fechas de las tareas que completé, de la más reciente a la más antigua. */
export function fechasCompletadas(tareas: TareaStats[], uid: string): Date[] {
  const r: Date[] = [];
  for (const t of tareas) {
    if (!completadaPorMi(t, uid)) continue;
    const d = momentoCompletada(t);
    if (d) r.push(d);
  }
  return r.sort((a, b) => b.getTime() - a.getTime());
}

export function contarDesde(fechas: Date[], desde: Date, ahora = new Date()) {
  const a = desde.getTime();
  const b = ahora.getTime();
  return fechas.filter((d) => d.getTime() >= a && d.getTime() <= b).length;
}

export interface Resumen {
  hoy: number;
  semana: number;
  mes: number;
}

export function resumen(fechas: Date[], ahora = new Date()): Resumen {
  return {
    hoy: contarDesde(fechas, inicioDia(ahora), ahora),
    semana: contarDesde(fechas, inicioSemana(ahora), ahora),
    mes: contarDesde(fechas, inicioMes(ahora), ahora),
  };
}

/** Serie de los últimos `n` días (el último es hoy) con la suma de `valor` por día. */
export function serieDiaria<T>(
  items: T[],
  n: number,
  fecha: (x: T) => Date | null,
  valor: (x: T) => number = () => 1,
  ahora = new Date(),
): Dia[] {
  const hoy = inicioDia(ahora);
  const dias: Dia[] = [];
  const indice = new Map<string, Dia>();
  for (let i = n - 1; i >= 0; i--) {
    const f = new Date(hoy);
    f.setDate(f.getDate() - i);
    const d = { clave: claveDia(f), fecha: f, valor: 0 };
    dias.push(d);
    indice.set(d.clave, d);
  }
  for (const x of items) {
    const f = fecha(x);
    if (!f) continue;
    const d = indice.get(claveDia(f));
    if (d) d.valor += valor(x);
  }
  return dias;
}

export interface Racha {
  actual: number;
  mejor: number;
  /** true si hoy ya cuenta (si no, la racha sigue viva desde ayer) */
  hoyCuenta: boolean;
}

/** Días seguidos completando algo. Si hoy aún no hay nada, la racha actual se cuenta hasta ayer. */
export function racha(fechas: Date[], ahora = new Date()): Racha {
  const dias = new Set(fechas.map(claveDia));
  const hoy = inicioDia(ahora);
  const hoyCuenta = dias.has(claveDia(hoy));
  let actual = 0;
  const cursor = new Date(hoy);
  if (!hoyCuenta) cursor.setDate(cursor.getDate() - 1);
  while (dias.has(claveDia(cursor))) {
    actual++;
    cursor.setDate(cursor.getDate() - 1);
  }
  // Mejor racha: recorre los días ordenados
  const ordenados = [...dias].sort();
  let mejor = 0;
  let corrida = 0;
  let previo: number | null = null;
  for (const c of ordenados) {
    const [y, m, d] = c.split("-").map(Number);
    const t = new Date(y, m - 1, d).getTime();
    // Diferencia redondeada para tolerar el cambio de horario
    corrida = previo !== null && Math.round((t - previo) / DIA_MS) === 1 ? corrida + 1 : 1;
    mejor = Math.max(mejor, corrida);
    previo = t;
  }
  return { actual, mejor: Math.max(mejor, actual), hoyCuenta };
}

/** Completadas por hora del día (24 casillas). */
export function porHora(fechas: Date[]): number[] {
  const h = new Array<number>(24).fill(0);
  for (const d of fechas) h[d.getHours()]++;
  return h;
}

/** Hora con más completadas, o null si no hay datos. */
export function horaPico(horas: number[]): number | null {
  let mejor = -1;
  let max = 0;
  horas.forEach((v, i) => {
    if (v > max) {
      max = v;
      mejor = i;
    }
  });
  return mejor < 0 ? null : mejor;
}

export interface PorLista {
  id: string | null;
  nombre: string;
  valor: number;
}

/**
 * Completadas por lista desde `desde`. Deja las `max` más grandes y junta el resto en "Otras".
 */
export function porLista(
  tareas: TareaStats[],
  uid: string,
  nombres: Map<string, string>,
  desde: Date,
  max = 6,
): PorLista[] {
  const cuenta = new Map<string | null, number>();
  for (const t of tareas) {
    if (!completadaPorMi(t, uid)) continue;
    const d = momentoCompletada(t);
    if (!d || d < desde) continue;
    cuenta.set(t.grupo_id, (cuenta.get(t.grupo_id) ?? 0) + 1);
  }
  const filas = [...cuenta.entries()]
    .map(([id, valor]) => ({
      id,
      valor,
      nombre: id ? (nombres.get(id) ?? "Lista sin acceso") : "Sin lista",
    }))
    .sort((a, b) => b.valor - a.valor || a.nombre.localeCompare(b.nombre));
  if (filas.length <= max) return filas;
  const resto = filas.slice(max - 1).reduce((s, f) => s + f.valor, 0);
  return [...filas.slice(0, max - 1), { id: "__otras", nombre: "Otras", valor: resto }];
}

/** Pendientes con fecha límite ya pasada. */
export function vencidasPendientes(tareas: TareaStats[], ahora = new Date()) {
  const a = ahora.getTime();
  return tareas.filter(
    (t) => !t.completada && t.fecha_limite && new Date(t.fecha_limite).getTime() < a,
  );
}

/** Minutos de enfoque por día de los últimos `n` días. */
export function enfoquePorDia(sesiones: SesionEnfoque[], n: number, ahora = new Date()) {
  return serieDiaria(
    sesiones,
    n,
    (s) => new Date(s.fin),
    (s) => s.minutos,
    ahora,
  );
}

/** Junta tareas de varias fuentes por id; las fuentes posteriores pisan a las anteriores. */
export function unirTareas(...fuentes: TareaStats[][]): TareaStats[] {
  const m = new Map<string, TareaStats>();
  for (const f of fuentes) for (const t of f) if (t && t.id) m.set(t.id, t);
  return [...m.values()];
}

/** "9 a. m." / "15 h" → texto corto de una hora del día. */
export function textoHora(h: number) {
  const d = new Date(2000, 0, 1, h);
  return d.toLocaleTimeString("es", { hour: "numeric" });
}

// ---------- Meta diaria (en el equipo) ----------

export interface MetaDiaria {
  activa: boolean;
  cantidad: number;
}

const CLAVE_META = "prodo-meta-diaria";
export const EVENTO_META = "prodo:meta-diaria";

export function leerMeta(): MetaDiaria {
  try {
    const m = JSON.parse(localStorage.getItem(CLAVE_META) ?? "null") as Partial<MetaDiaria> | null;
    if (m && typeof m.cantidad === "number")
      return { activa: Boolean(m.activa), cantidad: Math.min(50, Math.max(1, Math.round(m.cantidad))) };
  } catch {
    // valor dañado: se usa el de siempre
  }
  return { activa: false, cantidad: 5 };
}

export function guardarMeta(m: MetaDiaria) {
  localStorage.setItem(CLAVE_META, JSON.stringify(m));
  window.dispatchEvent(new Event(EVENTO_META));
}
