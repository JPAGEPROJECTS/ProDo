// Fechas, horas y repeticiones en lenguaje natural (español) al escribir una tarea:
// "mañana a las 5", "el viernes", "15 dic", "en 3 días", "cada lunes"…
// Lógica pura (sin React ni red): se puede probar con cualquier "ahora".
import type { Repeticion } from "@prodo/core";

export interface Deteccion {
  /** Día límite, AAAA-MM-DD (día local). */
  fecha: string | null;
  /** Hora, HH:MM (24 h). null = al final del día. */
  hora: string | null;
  repetir: Repeticion | null;
  /** Cada cuántos días/semanas/meses/años (1 por defecto). */
  repetirCada: number;
  /** Título sin el texto reconocido. */
  titulo: string;
  /** Fragmentos reconocidos, tal como se escribieron (sirven de clave para descartar). */
  fragmentos: string[];
}

const p2 = (n: number) => String(n).padStart(2, "0");
export const aFechaLocal = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

function sumarDias(base: Date, n: number) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + n);
  return d;
}

function sumarMeses(base: Date, n: number) {
  const d = new Date(base.getFullYear(), base.getMonth() + n, 1);
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(base.getDate(), ultimo));
  return d;
}

/** Cada carácter a minúscula y sin tilde, conservando la longitud (para ubicar lo reconocido en el original). */
export function normalizarMismoLargo(texto: string) {
  let r = "";
  for (const c of texto) {
    const n = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    // Un carácter fuera del BMP ocupa 2 unidades: se conserva tal cual
    r += n.length === c.length ? n : c.length === 1 ? (n[0] ?? c) : c;
  }
  return r;
}

const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MESES: Record<string, number> = {
  ene: 0, enero: 0, feb: 1, febrero: 1, mar: 2, marzo: 2, abr: 3, abril: 3, may: 4, mayo: 4,
  jun: 5, junio: 5, jul: 6, julio: 6, ago: 7, agosto: 7, sep: 8, sept: 8, set: 8, septiembre: 8,
  setiembre: 8, oct: 9, octubre: 9, nov: 10, noviembre: 10, dic: 11, diciembre: 11,
};
const NUMEROS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8,
  nueve: 9, diez: 10, quince: 15, veinte: 20, treinta: 30,
};

const DIA = "(domingo|lunes|martes|miercoles|jueves|viernes|sabado)";
const MES = `(${Object.keys(MESES).sort((a, b) => b.length - a.length).join("|")})\\.?`;
const NUM = `(\\d{1,3}|${Object.keys(NUMEROS).join("|")})`;
// Límites de palabra que entienden letras con tilde y la ñ
const I = "(?<![\\p{L}\\d@#/:])";
const F = "(?![\\p{L}\\d/])";
const re = (s: string) => new RegExp(I + s + F, "u");

const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : (NUMEROS[s] ?? NaN));

/** Próximo día de la semana: hoy cuenta solo si `incluirHoy`. */
function proximoDia(ahora: Date, dia: number, incluirHoy: boolean) {
  let n = (dia - ahora.getDay() + 7) % 7;
  if (n === 0 && !incluirHoy) n = 7;
  return sumarDias(ahora, n);
}

/** Día y mes sin año: este año, o el próximo si ya pasó. */
function fechaSinAnio(ahora: Date, dia: number, mes: number, anio?: number) {
  if (mes < 0 || mes > 11 || dia < 1 || dia > 31) return null;
  let y = anio ?? ahora.getFullYear();
  if (y < 100) y += 2000;
  let d = new Date(y, mes, dia);
  if (d.getMonth() !== mes) return null; // 31/2 y similares
  if (anio === undefined && d < sumarDias(ahora, 0)) {
    d = new Date(y + 1, mes, dia);
    if (d.getMonth() !== mes) return null;
  }
  return d;
}

/** Hora válida con am/pm o pista ("de la tarde"); sin pista, de 1 a 7 se entiende de la tarde. */
function armarHora(h: number, m: number, meridiano: string | undefined, conPista: boolean) {
  if (!Number.isFinite(h) || h > 23 || m > 59) return null;
  const mer = meridiano?.replace(/[\s.]/g, "");
  if (mer === "pm" || mer === "tarde" || mer === "noche") {
    if (h > 12) return null;
    if (h < 12) h += 12;
  } else if (mer === "am" || mer === "manana" || mer === "madrugada") {
    if (h > 12) return null;
    if (h === 12) h = 0;
  } else if (!conPista && h >= 1 && h <= 7) {
    h += 12;
  }
  return `${p2(h)}:${p2(m)}`;
}

interface Regla {
  tipo: "repetir" | "fecha" | "hora";
  re: RegExp;
  /** Devuelve lo reconocido o null si en realidad no aplica (fecha inválida…). */
  leer: (m: RegExpExecArray, ahora: Date) => Partial<Pick<Deteccion, "fecha" | "hora" | "repetir" | "repetirCada">> | null;
}

const UNIDAD_REP: Record<string, Repeticion> = {
  dia: "diaria", dias: "diaria", semana: "semanal", semanas: "semanal",
  mes: "mensual", meses: "mensual", ano: "anual", anos: "anual",
};

const MERIDIANO = "(?:\\s*(am|pm|a\\.\\s?m\\.?|p\\.\\s?m\\.?)|\\s+de\\s+la\\s+(manana|tarde|noche|madrugada))?";

// El orden importa: primero lo más específico.
const REGLAS: Regla[] = [
  // ---- Repeticiones ----
  {
    tipo: "repetir",
    re: re("(?:cada\\s+dia\\s+laborable|dias\\s+laborables|entre\\s+semana|de\\s+lunes\\s+a\\s+viernes)"),
    leer: () => ({ repetir: "laborables" }),
  },
  {
    tipo: "repetir",
    re: re(`(?:cada|todos\\s+los|todas\\s+las)\\s+${NUM}\\s+(dias|semanas|meses|anos)`),
    leer: (m) => {
      const n = num(m[1]);
      return n >= 1 && n <= 365 ? { repetir: UNIDAD_REP[m[2]], repetirCada: n } : null;
    },
  },
  {
    tipo: "repetir",
    re: re(`(?:cada|todos\\s+los)\\s+${DIA}s?`),
    leer: (m, ahora) => ({
      repetir: "semanal",
      fecha: aFechaLocal(proximoDia(ahora, DIAS.indexOf(m[1]), true)),
    }),
  },
  {
    tipo: "repetir",
    re: re("(?:cada\\s+(dia|semana|mes|ano)|todos\\s+los\\s+(dias|meses|anos)|todas\\s+las\\s+(semanas))"),
    leer: (m) => ({ repetir: UNIDAD_REP[m[1] ?? m[2] ?? m[3]] }),
  },
  {
    tipo: "repetir",
    // Solo los adverbios: "Informe mensual" es un título, no una repetición
    re: re("(?:(diari|semanal|mensual|anual)mente|a\\s+(diari)o)"),
    leer: (m) => ({
      repetir: ({ diari: "diaria", semanal: "semanal", mensual: "mensual", anual: "anual" } as const)[
        (m[1] ?? m[2]) as "diari"
      ],
    }),
  },
  // ---- Horas ----
  {
    tipo: "hora",
    re: re(`(?:a\\s+las?|sobre\\s+las?)\\s+(\\d{1,2})(?:[:.h](\\d{2}))?(?:\\s*(?:h|hs|hrs|horas))?${MERIDIANO}`),
    leer: (m) => {
      const h = armarHora(Number(m[1]), Number(m[2] ?? 0), m[3] ?? m[4], Boolean(m[2]) || Number(m[1]) > 12);
      return h ? { hora: h } : null;
    },
  },
  {
    tipo: "hora",
    re: re(`(\\d{1,2}):(\\d{2})(?:\\s*(?:h|hs|hrs))?${MERIDIANO}`),
    leer: (m) => {
      const h = armarHora(Number(m[1]), Number(m[2]), m[3] ?? m[4], true);
      return h ? { hora: h } : null;
    },
  },
  {
    tipo: "hora",
    re: re("(\\d{1,2})\\s*(am|pm|a\\.\\s?m\\.?|p\\.\\s?m\\.?)"),
    leer: (m) => {
      const h = armarHora(Number(m[1]), 0, m[2], true);
      return h ? { hora: h } : null;
    },
  },
  {
    tipo: "hora",
    re: re("(\\d{1,2})\\s+de\\s+la\\s+(manana|tarde|noche|madrugada)"),
    leer: (m) => {
      const h = armarHora(Number(m[1]), 0, m[2], true);
      return h ? { hora: h } : null;
    },
  },
  { tipo: "hora", re: re("(?:al\\s+)?mediodia"), leer: () => ({ hora: "12:00" }) },
  { tipo: "hora", re: re("(?:por|en)\\s+la\\s+manana"), leer: () => ({ hora: "09:00" }) },
  { tipo: "hora", re: re("(?:por|en)\\s+la\\s+tarde"), leer: () => ({ hora: "15:00" }) },
  { tipo: "hora", re: re("(?:por|en)\\s+la\\s+noche|esta\\s+noche"), leer: (_m, a) => ({ hora: "20:00", fecha: aFechaLocal(a) }) },
  // ---- Fechas ----
  { tipo: "fecha", re: re("(?:para\\s+)?pasado\\s+manana"), leer: (_m, a) => ({ fecha: aFechaLocal(sumarDias(a, 2)) }) },
  { tipo: "fecha", re: re("(?:para\\s+)?manana"), leer: (_m, a) => ({ fecha: aFechaLocal(sumarDias(a, 1)) }) },
  { tipo: "fecha", re: re("(?:para\\s+)?hoy"), leer: (_m, a) => ({ fecha: aFechaLocal(a) }) },
  {
    tipo: "fecha",
    re: re(`(?:para\\s+|dentro\\s+de\\s+)?(?:en\\s+)?${NUM}\\s+(dias?|semanas?|mes|meses|anos?)`),
    leer: (m, a) => {
      // "en"/"dentro de" es obligatorio: "3 días" suelto suele ser parte del título
      if (!/^(para\s+|dentro\s+de\s+)?en\s|^dentro\s+de\s/.test(m[0])) return null;
      const n = num(m[1]);
      if (!(n >= 1 && n <= 999)) return null;
      const u = m[2];
      const d = u.startsWith("dia")
        ? sumarDias(a, n)
        : u.startsWith("semana")
          ? sumarDias(a, 7 * n)
          : u.startsWith("mes")
            ? sumarMeses(a, n)
            : sumarMeses(a, 12 * n);
      return { fecha: aFechaLocal(d) };
    },
  },
  {
    tipo: "fecha",
    re: re("(?:para\\s+)?(?:la\\s+)?(?:proxima\\s+semana|semana\\s+que\\s+viene)"),
    leer: (_m, a) => ({ fecha: aFechaLocal(proximoDia(a, 1, false)) }),
  },
  {
    tipo: "fecha",
    re: re("(?:para\\s+)?(?:el\\s+|este\\s+)?fin\\s+de\\s+semana"),
    leer: (_m, a) => ({ fecha: aFechaLocal(a.getDay() === 0 ? a : proximoDia(a, 6, true)) }),
  },
  {
    tipo: "fecha",
    re: re("(?:para\\s+)?(?:a\\s+)?fin\\s+de\\s+mes"),
    leer: (_m, a) => ({ fecha: aFechaLocal(new Date(a.getFullYear(), a.getMonth() + 1, 0)) }),
  },
  {
    tipo: "fecha",
    re: re(`(?:para\\s+|hasta\\s+)?(?:el\\s+)?(\\d{1,2})\\s*(?:de\\s+)?${MES}(?:\\s*(?:de\\s+|del\\s+)?(\\d{4}))?`),
    leer: (m, a) => {
      const d = fechaSinAnio(a, Number(m[1]), MESES[m[2]], m[3] ? Number(m[3]) : undefined);
      return d ? { fecha: aFechaLocal(d) } : null;
    },
  },
  {
    tipo: "fecha",
    re: re("(?:para\\s+|hasta\\s+)?(?:el\\s+)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{2}|\\d{4}))?"),
    leer: (m, a) => {
      const d = fechaSinAnio(a, Number(m[1]), Number(m[2]) - 1, m[3] ? Number(m[3]) : undefined);
      return d ? { fecha: aFechaLocal(d) } : null;
    },
  },
  {
    tipo: "fecha",
    re: re(`(?:para\\s+|hasta\\s+)?(?:(el|este)\\s+)?(?:proximo\\s+)?${DIA}(?:\\s+que\\s+viene)?`),
    // "este viernes" dicho un viernes es hoy; "el viernes" es el de la semana que viene
    leer: (m, a) => ({ fecha: aFechaLocal(proximoDia(a, DIAS.indexOf(m[2]), m[1] === "este")) }),
  },
];

/**
 * Busca fecha, hora y repetición en el texto. Lo reconocido se quita del título.
 * `#lista` y `@usuario` se dejan tal cual.
 */
export function analizarTexto(texto: string, ahora = new Date()): Deteccion {
  let original = texto;
  let norm = normalizarMismoLargo(texto);
  const r: Deteccion = { fecha: null, hora: null, repetir: null, repetirCada: 1, titulo: texto, fragmentos: [] };
  const usados = new Set<Regla["tipo"]>();

  for (const regla of REGLAS) {
    if (usados.has(regla.tipo)) continue;
    // La repetición ya fija el día ("cada lunes"): no se busca otra fecha encima
    if (regla.tipo === "fecha" && r.fecha) continue;
    const m = regla.re.exec(norm);
    if (!m) continue;
    const v = regla.leer(m, ahora);
    if (!v) continue;
    usados.add(regla.tipo);
    if (v.repetir) r.repetir = v.repetir;
    if (v.repetirCada) r.repetirCada = v.repetirCada;
    if (v.hora) r.hora = v.hora;
    if (v.fecha && !r.fecha) r.fecha = v.fecha;
    r.fragmentos.push(original.slice(m.index, m.index + m[0].length));
    // Se borra del texto (con espacios, para no mover los índices)
    const hueco = " ".repeat(m[0].length);
    original = original.slice(0, m.index) + hueco + original.slice(m.index + m[0].length);
    norm = norm.slice(0, m.index) + hueco + norm.slice(m.index + m[0].length);
  }

  if (!r.fragmentos.length) return r;

  // Solo hora: hoy, o mañana si esa hora ya pasó
  if (r.hora && !r.fecha) {
    const [h, mi] = r.hora.split(":").map(Number);
    const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), h, mi);
    r.fecha = aFechaLocal(hoy <= ahora ? sumarDias(ahora, 1) : ahora);
  }
  // Una repetición necesita fecha para calcular la siguiente
  if (r.repetir && !r.fecha) r.fecha = aFechaLocal(ahora);

  r.titulo = original
    .replace(/\s+/g, " ")
    // Conectores que quedan colgando al final ("Llamar a Juan el", "Pagar para")
    .replace(/\s+(?:el|la|los|las|de|del|para|a|en|y|,|-)\s*$/i, "")
    .replace(/[\s,;-]+$/, "")
    .trim();
  return r;
}

/** Fecha y hora locales a ISO 8601 con el desfase de la zona horaria ("2026-12-26T17:00:00-05:00"). */
export function aIsoLocal(fecha: string, hora: string | null) {
  const [y, mo, d] = fecha.split("-").map(Number);
  const [h, mi] = (hora ?? "23:59").split(":").map(Number);
  const dt = new Date(y, mo - 1, d, h, mi, 0);
  const off = -dt.getTimezoneOffset();
  const signo = off >= 0 ? "+" : "-";
  const abs = Math.abs(off);
  return `${aFechaLocal(dt)}T${p2(dt.getHours())}:${p2(dt.getMinutes())}:00${signo}${p2(Math.floor(abs / 60))}:${p2(abs % 60)}`;
}

/** "Vence vie 26 dic, 17:00", "Vence mañana", "Vence hoy, 9:30 · Cada semana". */
export function describirDeteccion(d: Pick<Deteccion, "fecha" | "hora">, ahora = new Date()) {
  if (!d.fecha) return "";
  const [y, mo, di] = d.fecha.split("-").map(Number);
  const f = new Date(y, mo - 1, di, 12);
  const hoy = aFechaLocal(ahora);
  const dia =
    d.fecha === hoy
      ? "hoy"
      : d.fecha === aFechaLocal(sumarDias(ahora, 1))
        ? "mañana"
        : f
            .toLocaleDateString("es", {
              weekday: "short",
              day: "numeric",
              month: "short",
              ...(y !== ahora.getFullYear() ? { year: "numeric" } : {}),
            })
            .replace(/,/g, "")
            .replace(/\./g, "");
  return `Vence ${dia}${d.hora ? `, ${d.hora}` : ""}`;
}
