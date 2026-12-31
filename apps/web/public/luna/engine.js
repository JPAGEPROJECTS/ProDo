// Port of Luna's domain/Engine.kt and domain/Advice.kt. Keep both in step: the same data must give
// the same dates on Android and on the web. Days are epoch-day integers. State uses database columns.

export const PHASES = { MENSTRUAL: "Menstruación", FOLLICULAR: "Fase folicular", OVULATION: "Ovulación", LUTEAL: "Fase lútea" };
export const CONFIDENCE = { LOW: "Baja", MEDIUM: "Media", HIGH: "Alta" };
export const HORMONAL = new Set(["pill", "injection", "implant", "patch"]);
export const MAY_STOP_BLEEDING = new Set(["injection", "implant", "iud_hormonal"]);

const PERIOD_FLOW = 2;
const MAX_GAP_DAYS = 3;
const MIN_CYCLE = 15;
const MAX_CYCLE = 90;
const RECENT = 6;
const FUTURE_CYCLES = 12;
const FERTILE_MUCUS = new Set(["watery", "eggwhite"]);
const UNPREDICTABLE = new Set(["injection", "implant"]);

export const toDay = (iso) => Math.round(Date.parse(iso + "T00:00:00Z") / 86400000);
export const toIso = (day) => new Date(day * 86400000).toISOString().slice(0, 10);
export function todayDay() {
  const d = new Date();
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}

/** Full years, or null without a birth date. */
export function ageOf(profile, today = todayDay()) {
  if (!profile.birth_date) return null;
  const [by, bm, bd] = profile.birth_date.split("-").map(Number);
  const t = new Date(today * 86400000);
  let age = t.getUTCFullYear() - by;
  const m = t.getUTCMonth() + 1;
  if (m < bm || (m === bm && t.getUTCDate() < bd)) age--;
  return age;
}
/** Unknown age is treated as a minor. */
export const isMinor = (profile, today = todayDay()) => (ageOf(profile, today) ?? 0) < 18;

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  return Math.round((s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2);
};
const range = (start, end) => ({ start, end });
const inside = (r, d) => d >= r.start && d <= r.end;
const periodLengthOf = (p) => p.end - p.start + 1;

const dayLogs = (state) =>
  Object.values(state.logs).map((l) => ({ ...l, d: toDay(l.day) })).sort((a, b) => a.d - b.d);

export function analyze(state, today = todayDay(), endedPeriod = 0) {
  const profile = state.profile;
  const age = ageOf(profile, today) ?? 0;
  const minor = age < 18;
  const hormonal = HORMONAL.has(profile.method);
  const luteal = lutealOf(state);
  const logs = dayLogs(state).filter((l) => l.d <= today);
  const bleeding = findBleeding(logs);
  const periods = bleeding.periods;
  const cycles = periods.map((p, i) => ({
    start: p.start,
    periodLength: periodLengthOf(p),
    length: periods[i + 1] ? periods[i + 1].start - p.start : null,
  }));

  const recent = plausible(cycles.map((c) => c.length).filter((n) => n !== null), profile.cycle_length).slice(-RECENT);
  const cycleLength = recent.length ? median(recent) : clamp(profile.cycle_length, MIN_CYCLE, MAX_CYCLE);
  const done = periods.filter((p) => today - p.end > 2 && periodLengthOf(p) >= 2 && periodLengthOf(p) <= 10).slice(-RECENT);
  const periodLength = done.length ? median(done.map(periodLengthOf)) : clamp(profile.period_length, 1, 14);

  const spread = recent.length < 2 ? 0 : Math.max(...recent) - Math.min(...recent);
  const maxSpread = minor ? 14 : age >= 26 && age <= 41 ? 7 : 9;
  const [lo, hi] = minor ? [21, 45] : [24, 38];
  const irregular = !hormonal && ((recent.length >= 3 && spread > maxSpread) ||
    (recent.length >= 2 && (cycleLength < lo || cycleLength > hi)));

  const last = periods.at(-1) ?? null;
  const emergency = !minor && last !== null &&
    state.intimacies.some((i) => i.emergency_pill && toDay(i.day) >= last.start && toDay(i.day) <= today);
  let confidence =
    irregular || emergency || UNPREDICTABLE.has(profile.method) ? "LOW"
      : recent.length >= 4 && spread <= 4 ? "HIGH"
        : recent.length >= 2 && spread <= maxSpread ? "MEDIUM"
          : "LOW";
  if (profile.method === "iud_hormonal" && confidence === "HIGH") confidence = "MEDIUM";

  if (last === null) {
    const test = logs.filter((l) => l.pregnancy_test).at(-1)?.pregnancy_test;
    return {
      phase: null, cycleDay: null, cycleLength, periodLength, nextPeriod: null, nextPeriodDay: null,
      ovulation: null, ovulationConfirmed: false, fertile: null, daysToPeriod: null, late: 0,
      confidence: "LOW", cycles, irregular: false,
      alerts: test === "positive" ? [pregnancyAlert(minor, profile.method)] : [],
      periodStart: null, bleeding: false, widenBefore: 0, widenAfter: 0, periodClosed: false,
    };
  }

  const cycleDay = today - last.start + 1;
  const currentLogs = logs.filter((l) => l.d >= last.start);
  const pregnant = currentLogs.filter((l) => l.pregnancy_test).at(-1)?.pregnancy_test === "positive";
  const stale = cycleDay > MAX_CYCLE;

  const base = (recent.length === 0 ? 4 : recent.length === 1 ? 3 : recent.length < 4 || spread > 4 ? 2 : 1) +
    (minor && recent.length < 3 ? 2 : 0);
  let before = Math.min(Math.max(base, recent.length ? cycleLength - Math.min(...recent) : 0), 14);
  let after = Math.min(Math.max(base, recent.length ? Math.max(...recent) - cycleLength : 0), 14);
  if (UNPREDICTABLE.has(profile.method)) {
    before = Math.max(before, 7);
    after = Math.max(after, 14);
  }
  const calendarBefore = before;
  const calendarAfter = after;

  const sig = hormonal ? null : signal(currentLogs, last.start, last.start + periodLength, today);
  const confirmed = sig !== null && sig.evidence !== "MUCUS";
  let expected = last.start + cycleLength;
  if (confirmed) {
    expected = sig.day + luteal;
    before = 2;
    after = 2;
  }
  if (sig?.evidence === "MUCUS") after = Math.max(after, Math.min(sig.day + luteal - expected, 14));
  if (emergency) {
    before = Math.max(before, 5);
    after = Math.max(after, 7);
  }
  const next = range(expected - before, expected + after);
  const late = pregnant ? 0 : Math.max(today - next.end, 0);
  const predicting = !pregnant && !stale;

  const [ruleBefore, ruleAfter] = widening(confidence, irregular, calendarBefore, calendarAfter);
  const wideBefore = Math.max(ruleBefore, recent.length ? clamp(cycleLength - Math.min(...recent), 0, 10) : 0);
  const wideAfter = Math.max(ruleAfter, recent.length ? clamp(Math.max(...recent) - cycleLength, 0, 10) : 0);

  let ovulation = null;
  let fertile = null;
  if (!hormonal && predicting) {
    const calendar = calendarOvulation(last.start, cycleLength, luteal);
    const day = sig?.day ?? calendar;
    ovulation = day;
    const delay = emergency ? 7 : 0;
    switch (sig?.evidence) {
      case "TEMPERATURE": fertile = range(day - 5, day + 3); break;
      case "LH": fertile = range(day - 5, day + 1); break;
      case "MUCUS":
        fertile = range(Math.min(day, calendar) - 5 - wideBefore, Math.max(day, calendar) + 1 + Math.max(wideAfter, delay));
        break;
      default: fertile = range(day - 5 - wideBefore, day + 1 + Math.max(wideAfter, delay));
    }
  }

  const closed = endedPeriod >= last.start && endedPeriod < last.start + MIN_CYCLE;
  const bleedingNow = !pregnant && (today <= last.end || (!closed &&
    (cycleDay <= periodLength || (today - last.end === 1 && cycleDay <= 10))));
  const phase = !predicting ? null
    : bleedingNow ? "MENSTRUAL"
      : ovulation !== null
        ? today < ovulation - 1 ? "FOLLICULAR" : today <= ovulation + 1 ? "OVULATION" : "LUTEAL"
        : today < expected - luteal ? "FOLLICULAR" : "LUTEAL";

  const alerts = buildAlerts({
    state, today, minor, periods, between: bleeding.between, logs, currentLogs, last,
    cycleDay, late, pregnant, emergency, irregular,
  });
  return {
    phase, cycleDay, cycleLength, periodLength,
    nextPeriod: predicting ? next : null,
    nextPeriodDay: predicting ? expected : null,
    ovulation,
    ovulationConfirmed: ovulation !== null && confirmed,
    fertile: knownMinor(state, today) ? null : fertile,
    daysToPeriod: predicting ? Math.max(expected - today, 0) : null,
    late, confidence, cycles, irregular, alerts,
    periodStart: last.start, bleeding: bleedingNow,
    widenBefore: wideBefore, widenAfter: wideAfter, periodClosed: closed,
  };
}

/** A shared view carries no birth date, so it is not "known": permissions decide there. */
function knownMinor(state, today) {
  const age = ageOf(state.profile, today);
  return age !== null && age < 18;
}

/** What to paint on a day: NONE, PERIOD, PREDICTED_PERIOD, FERTILE or OVULATION. */
export function dayKind(a, state, day) {
  if ((state.logs[toIso(day)]?.flow ?? 0) >= PERIOD_FLOW) return "PERIOD";
  if (a.cycles.some((c) => day >= c.start && day < c.start + c.periodLength)) return "PERIOD";
  const last = a.cycles.at(-1);
  if (!last) return "NONE";
  const today = last.start + (a.cycleDay ?? 1) - 1;
  const hormonal = HORMONAL.has(state.profile.method);
  const luteal = lutealOf(state);
  const minor = knownMinor(state, today);

  if (day < last.start) {
    if (hormonal) return "NONE";
    const cycle = a.cycles.filter((c) => c.start <= day).at(-1);
    if (!cycle || cycle.length === null) return "NONE";
    if (cycle.length > Math.max(45, a.cycleLength * 1.7)) return "NONE";
    const end = cycle.start + cycle.length;
    const logs = dayLogs(state).filter((l) => l.d >= cycle.start && l.d < end);
    const ovulation = signal(logs, cycle.start, cycle.start + cycle.periodLength, end)?.day ??
      calendarOvulation(cycle.start, cycle.length, luteal);
    return fertileKind(day, ovulation, minor ? null : range(ovulation - 5, ovulation + 1));
  }

  const periodEnd = last.start + a.periodLength - 1;
  const lastBleed = last.start + last.periodLength - 1;
  if (a.bleeding && !a.periodClosed && day >= today && day > lastBleed && day <= periodEnd) return "PREDICTED_PERIOD";

  const next = a.nextPeriodDay;
  if (next !== null && a.late === 0 && day >= today) {
    const first = Math.max(next, today);
    for (let k = 0; k < FUTURE_CYCLES; k++) {
      const start = first + k * a.cycleLength;
      if (day >= start && day < start + a.periodLength) return "PREDICTED_PERIOD";
      if (hormonal) continue;
      const ovulation = calendarOvulation(start, a.cycleLength, luteal);
      const window = range(ovulation - 5 - a.widenBefore, ovulation + 1 + a.widenAfter);
      const kind = fertileKind(day, ovulation, minor ? null : window);
      if (kind !== "NONE") return kind;
    }
  }
  if (a.ovulation === null) return "NONE";
  return fertileKind(day, a.ovulation, a.fertile);
}

const fertileKind = (day, ovulation, window) =>
  day === ovulation ? "OVULATION" : window && inside(window, day) ? "FERTILE" : "NONE";

function widening(confidence, irregular, before, after) {
  if (irregular) return [clamp(before, 3, 7), clamp(after, 3, 7)];
  return confidence === "LOW" ? [2, 2] : [0, 0];
}

const lutealOf = (state) => clamp(state.profile.luteal_length, 9, 18);
const calendarOvulation = (start, cycleLength, luteal) => start + Math.max(cycleLength - luteal, 6);

function findBleeding(logs) {
  const groups = [];
  for (const log of logs) {
    if (log.flow < PERIOD_FLOW) continue;
    const current = groups.at(-1);
    if (current && log.d - current.end <= MAX_GAP_DAYS) current.end = log.d;
    else groups.push({ start: log.d, end: log.d });
  }
  const periods = [];
  const between = [];
  for (const g of groups) {
    const previous = periods.at(-1);
    if (previous && g.start - previous.start < MIN_CYCLE) between.push(g.start);
    else periods.push(g);
  }
  for (const log of logs) {
    if (log.flow !== 1 || !periods.length || log.d < periods[0].start) continue;
    if (!periods.some((p) => log.d >= p.start - 3 && log.d <= p.end + 3)) between.push(log.d);
  }
  return { periods, between: between.sort((a, b) => a - b) };
}

/** Drops lengths that are out of range or look like a period that was never logged. */
function plausible(lengths, profileLength) {
  const valid = lengths.filter((n) => n >= MIN_CYCLE && n <= MAX_CYCLE);
  if (!valid.length) return valid;
  const reference = valid.length >= 3 ? median(valid)
    : valid.length === 2 ? Math.min(...valid)
      : Math.min(Math.min(...valid), Math.max(profileLength, MIN_CYCLE));
  return valid.filter((n) => n <= Math.max(45, reference * 1.7));
}

/** Ovulation evidence inside one cycle. */
function signal(logs, start, earliest, now) {
  const temperature = temperatureShift(logs);
  let lh = null;
  let previous = null;
  for (const l of logs) {
    if (l.lh_test !== "positive" || l.d < start + 5) continue;
    if (previous === null || l.d - previous > 3) lh = l.d;
    previous = l.d;
  }
  const fromLh = lh === null ? null : lh + 1;
  if (temperature !== null) {
    const agree = fromLh !== null && Math.abs(fromLh - temperature) <= 2;
    return { day: agree ? fromLh : temperature, evidence: "TEMPERATURE" };
  }
  if (fromLh !== null) return { day: fromLh, evidence: "LH" };

  const peak = logs.filter((l) => FERTILE_MUCUS.has(l.mucus) && l.d >= earliest).at(-1)?.d;
  if (peak === undefined) return null;
  const driedUp = logs.some((l) => l.d > peak && l.mucus);
  return { day: !driedUp && now - peak <= 1 ? peak + 1 : peak, evidence: "MUCUS" };
}

/** Three-over-six rule; the third high reading must be 0.2 C above the six before. */
function temperatureShift(logs) {
  const temps = logs.filter((l) => l.bbt != null && l.bbt >= 35 && l.bbt <= 37.8).map((l) => [l.d, l.bbt]);
  for (let i = 6; i <= temps.length - 3; i++) {
    const low = temps.slice(i - 6, i);
    const high = temps.slice(i, i + 3);
    if (low.at(-1)[0] - low[0][0] > 10 || high.at(-1)[0] - high[0][0] > 4) continue;
    const cover = Math.max(...low.map((t) => t[1]));
    if (high.every((t) => t[1] > cover + 0.001) && high[2][1] >= cover + 0.2 - 0.001) return high[0][0] - 1;
  }
  return null;
}

function buildAlerts({ state, today, minor, periods, between, logs, currentLogs, last, cycleDay, late, pregnant, emergency, irregular }) {
  const out = [];
  const help = minor ? "Habla con un adulto de confianza o con un médico." : "Consulta con un profesional de salud.";
  const method = state.profile.method;
  const urgent = "busca atención médica de inmediato.";
  const positive = logs.filter((l) => l.pregnancy_test === "positive").at(-1)?.d;
  const retested = positive !== undefined && logs.some((l) => l.d > positive && l.pregnancy_test === "negative");

  if (pregnant) {
    out.push(pregnancyAlert(minor, method));
    const since = currentLogs.filter((l) => l.pregnancy_test === "positive").at(-1).d;
    if (currentLogs.some((l) => l.d >= since && l.flow > 0)) {
      out.push(`Registraste sangrado después de una prueba positiva: ${urgent}`);
    }
  } else if (cycleDay > MAX_CYCLE) {
    let text = "Llevas más de 90 días sin un periodo registrado y ya no podemos estimar el siguiente. " +
      "Si ya te bajó, regístralo. Si no, pide una revisión médica.";
    text += minor ? " Cuéntaselo a un adulto de confianza." : " Si hubo relaciones, hazte una prueba de embarazo.";
    if (method !== "none" && method !== "condom") {
      text += minor ? " Algunos tratamientos hormonales pueden detener el sangrado."
        : " Algunos métodos anticonceptivos pueden detener el sangrado.";
    }
    out.push(text);
  } else if (late > 0) {
    let text = `Tu periodo lleva ${late} ${late === 1 ? "día" : "días"} de atraso según tu historial.`;
    if (MAY_STOP_BLEEDING.has(method)) text += " Con tu método es común que se retrase o no llegue.";
    text += minor
      ? " Los ciclos pueden variar. Si te preocupa, habla con un adulto de confianza o con un médico."
      : currentLogs.filter((l) => l.pregnancy_test).at(-1)?.pregnancy_test === "negative"
        ? " Tu prueba salió negativa; si sigue sin bajar, repítela en una semana o consulta con un profesional de salud."
        : " Si hubo relaciones, puedes hacerte una prueba de embarazo.";
    out.push(text);
  }

  if (!pregnant && positive !== undefined && !retested && positive < last.start &&
    last.start - positive <= 60 && cycleDay <= 30) {
    out.push("Registraste sangrado después de una prueba de embarazo positiva. " +
      `Conviene que te revisen pronto; si hay dolor fuerte, mucho sangrado o mareo, ${urgent}`);
  }

  if (emergency) {
    out.push("La pastilla de emergencia puede adelantar o atrasar tu periodo y no protege en las " +
      "relaciones siguientes. Si se atrasa más de una semana, o pasan 3 semanas sin que llegue, hazte una prueba de embarazo.");
  }

  const recent = periods.filter((p) => today - p.start <= 180).slice(-3);
  const copper = method === "iud_copper" ? " Con el DIU de cobre puede pasar, sobre todo los primeros meses." : "";
  if (recent.some((p) => periodLengthOf(p) > 7)) out.push(`Tuviste un periodo de más de 7 días.${copper} ${help}`);
  const repeated = (test, minDays) =>
    recent.filter((p) => logs.filter((l) => l.d >= p.start && l.d <= p.end && test(l)).length >= minDays).length >= 2;
  if (repeated((l) => l.flow >= 4, 3)) {
    out.push(`Tu sangrado ha sido muy abundante en varios periodos.${copper} ${help} ` +
      `Si empapas una toalla o tampón cada hora durante dos horas o más, o te sientes desmayar, ${urgent}`);
  }
  if (repeated((l) => l.pain >= 3, 1)) out.push(`Has tenido dolor fuerte en varios periodos. No tienes que aguantarlo. ${help}`);
  const flowOn = (d) => state.logs[toIso(d)]?.flow ?? 0;
  const heavyBetween = between.some((d) => today - d <= 90 && flowOn(d) >= PERIOD_FLOW);
  const spotting = between.filter((d) => today - d <= 90 && flowOn(d) === 1).length;
  if (heavyBetween || spotting >= 2) {
    let text = "Registraste sangrado entre periodos.";
    if (HORMONAL.has(method) || method === "iud_hormonal") text += " Puede pasar con métodos hormonales.";
    out.push(`${text} Si se repite, revísalo. ${help}`);
  }
  if (irregular && !pregnant) {
    out.push(minor
      ? "Tus ciclos varían bastante. Es común en los primeros años; si te preocupa, coméntalo con un adulto de confianza o un médico."
      : "Tus ciclos son irregulares, así que las fechas son menos precisas. Conviene comentarlo con un profesional de salud.");
  }
  return out;
}

function pregnancyAlert(minor, method) {
  let text = "Registraste una prueba de embarazo positiva, así que las predicciones quedan en pausa. " +
    (minor ? "Habla con un adulto de confianza o con un médico." : "Consulta con un profesional de salud.");
  if (method === "iud_copper" || method === "iud_hormonal") {
    text += " Con un DIU puesto hay que revisarlo cuanto antes, para descartar un embarazo fuera del útero.";
  }
  return `${text} Si tienes dolor fuerte en el vientre, sangrado o desmayo, busca atención médica de inmediato.`;
}

export const adviceForPhase = (phase, minor) => ({
  MENSTRUAL: [
    "El calor en el vientre o la espalda suele aliviar los cólicos.",
    "Moverte suave, como caminar o estirarte, puede reducir el dolor.",
    "Incluye alimentos con hierro, como lentejas, frijoles o carne, y acompáñalos con fruta rica en vitamina C.",
    minor ? "Cambia tu toalla o copa con regularidad. Si el dolor no te deja ir a clases, cuéntaselo a un adulto de confianza."
      : "Cambia toalla, tampón o copa con regularidad. Un tampón no debe quedar puesto más de 8 horas.",
  ],
  FOLLICULAR: [
    "Mucha gente nota más energía estos días: buen momento para retomar actividad física.",
    "Mantén horarios de sueño estables; ayudan a la regularidad.",
    "Come variado, con proteína, verduras y suficiente agua.",
  ],
  OVULATION: minor ? [
    "Puede aparecer un flujo transparente y elástico: es normal.",
    "Algunas sienten una molestia leve en un lado del vientre. Si es fuerte o no se quita, avisa a un adulto.",
    "Hidrátate y sigue con tu actividad habitual.",
  ] : [
    "Son los días con más probabilidad de embarazo. Esta estimación no sirve como anticonceptivo.",
    "El condón protege contra las infecciones de transmisión sexual en cualquier fase.",
    "El flujo tipo clara de huevo es una señal habitual de estos días.",
    "Una molestia leve en un lado del vientre puede ser normal; un dolor fuerte merece consulta.",
  ],
  LUTEAL: [
    "Es común sentir hinchazón, antojos o cambios de ánimo antes del periodo.",
    "Reducir sal, cafeína y bebidas azucaradas puede ayudar con la hinchazón y el descanso.",
    "El ejercicio regular y dormir bien suelen suavizar los síntomas premenstruales.",
    minor ? "Ten a mano una toalla en tu mochila. Si el ánimo te pesa mucho, habla con alguien de confianza."
      : "Lleva contigo lo que usas para el periodo. Si el ánimo te afecta mucho, consúltalo.",
  ],
})[phase];

/** Also shown to a minor's trusted person, so it must stay free of sexual content. */
export const adviceForPartner = (phase) => ({
  MENSTRUAL: [
    "Puede tener cólicos o cansancio. Ofrece una bolsa de calor, agua o algo rico.",
    "Pregúntale qué necesita en lugar de suponerlo.",
    "Ayuda con pendientes de la casa sin que tenga que pedirlo.",
  ],
  FOLLICULAR: [
    "Suele ser una etapa de más energía: buen momento para planear algo juntos.",
    "Acompaña sus proyectos y rutinas de ejercicio si tiene ganas.",
  ],
  OVULATION: [
    "Puede sentirse con energía o notar una molestia leve en el vientre.",
    "Cada persona lo vive distinto: escucha cómo se siente hoy.",
  ],
  LUTEAL: [
    "Antes del periodo puede haber antojos, sensibilidad o cansancio. Ten paciencia.",
    "No atribuyas sus emociones al ciclo: escúchala y tómala en serio.",
    "Un detalle sencillo, como su merienda favorita o dejarla descansar, ayuda.",
  ],
})[phase];
