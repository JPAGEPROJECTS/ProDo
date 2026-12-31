// Port of screens/Insights.kt, chart first. Also provides the blocks the partner view reuses.
import { getState, Catalog } from "/luna/data.js";
import { analyze, dayKind, todayDay, toDay, toIso, isMinor, ageOf, HORMONAL, PHASES, CONFIDENCE } from "/luna/engine.js";
import { h, icon, title, label, muted, card, empty, secondaryButton, fmtDate, fmtDays } from "/luna/ui.js";
import { svg, phaseStrip, columns, fold } from "/luna/charts.js";

const PHASE_ORDER = ["MENSTRUAL", "FOLLICULAR", "OVULATION", "LUTEAL"];
const SHORT_PHASE = { MENSTRUAL: "Regla", FOLLICULAR: "Folicular", OVULATION: "Ovulación", LUTEAL: "Lútea" };
const KIND_NAMES = {
  period: "Regla", predicted: "Regla estimada", fertile: "Fértil estimado",
  ovulation: "Ovulación estimada", rest: "Resto del ciclo",
};
const GUIDE = "Estos datos son una guía, no un diagnóstico.";
const MAX_STRIP_DAYS = 90;
const RECENT_STRIPS = 6;

/** Fertile days and ovulation are never drawn for a known minor or with a hormonal method. */
function allowsFertile(profile, fertile) {
  const age = ageOf(profile);
  return !!fertile && !(age !== null && age < 18) && !HORMONAL.has(profile.method);
}

/** Times each symptom and mood was logged per phase, placing each day inside its own cycle.
 *  [merged]: without ovulation (minors, hormonal methods), every day outside the period is "rest". */
function byPhase(state, a, merged) {
  const counts = {};
  for (const log of Object.values(state.logs)) {
    if (!log.symptoms.length && !log.moods.length) continue;
    const day = toDay(log.day);
    const cycle = a.cycles.filter((c) => c.start <= day).at(-1);
    if (!cycle) continue;
    const index = day - cycle.start;
    const length = cycle.length ?? a.cycleLength;
    if (index >= Math.max(length, a.cycleLength) + 14) continue;
    const ovulation = length - state.profile.luteal_length;
    const phase = index < cycle.periodLength ? "MENSTRUAL"
      : merged ? "FOLLICULAR"
        : index < ovulation - 1 ? "FOLLICULAR"
          : index <= ovulation + 1 ? "OVULATION" : "LUTEAL";
    const map = (counts[phase] ??= new Map());
    const names = [
      ...log.symptoms.map((s) => Catalog.SYMPTOMS[s]),
      ...log.moods.map((m) => Catalog.MOODS[m]),
    ].filter(Boolean);
    for (const name of names) map.set(name, (map.get(name) ?? 0) + 1);
  }
  return counts;
}

/** Grid of the most repeated items (top four of each phase) by phase. One hue, the count in each cell. */
function heatmap(counts, merged) {
  const phases = merged ? ["MENSTRUAL", "FOLLICULAR"] : PHASE_ORDER;
  const names = new Set();
  for (const p of phases) {
    for (const [name] of [...(counts[p] ?? [])].sort((x, y) => y[1] - x[1]).slice(0, 4)) names.add(name);
  }
  if (!names.size) return null;
  const count = (p, name) => counts[p]?.get(name) ?? 0;
  const total = (name) => phases.reduce((s, p) => s + count(p, name), 0);
  const rows = [...names].sort((x, y) => total(y) - total(x));
  const top = Math.max(...rows.flatMap((name) => phases.map((p) => count(p, name))));
  const fullName = (p) => (merged && p === "FOLLICULAR" ? "Resto del ciclo" : PHASES[p]);
  return h("table", { class: "in-heat" },
    h("caption", { class: "in-sr" }, "Veces que anotaste cada síntoma o ánimo en cada fase del ciclo"),
    h("thead", {}, h("tr", {}, h("td"),
      phases.map((p) => h("th", { scope: "col", "aria-label": fullName(p) },
        merged && p === "FOLLICULAR" ? "Resto" : SHORT_PHASE[p])))),
    h("tbody", {}, rows.map((name) => h("tr", {},
      h("th", { scope: "row" }, name),
      phases.map((p) => {
        const n = count(p, name);
        const level = n ? Math.ceil((n / top) * 4) : 0;
        return h("td", { class: `in-level-${level}`, title: `${name}, ${fullName(p)}: ${n === 1 ? "1 vez" : `${n} veces`}` }, String(n));
      })))));
}

function legend(kinds) {
  return h("ul", { class: "in-legend" }, kinds.map((kind) =>
    h("li", {}, h("span", { class: `in-key is-${kind}`, "aria-hidden": "true" }), KIND_NAMES[kind])));
}

/** What to paint on each of [days] days from [start]. */
function kindsOf(state, a, start, days, showFertile) {
  return Array.from({ length: days }, (_, i) => {
    const kind = dayKind(a, state, start + i);
    if (kind === "PERIOD") return "period";
    if (kind === "PREDICTED_PERIOD") return "predicted";
    if (showFertile && kind === "FERTILE") return "fertile";
    if (showFertile && kind === "OVULATION") return "ovulation";
    return "rest";
  });
}

function historyCard(state, a, showFertile) {
  const current = (c) => c.length === null;
  const daysOf = (c) => Math.min(MAX_STRIP_DAYS,
    current(c) ? Math.max(a.cycleLength, a.cycleDay ?? 1, c.periodLength) : c.length);
  const cycles = a.cycles.slice(-24).reverse();
  const scale = Math.max(...cycles.map(daysOf));
  const logs = Object.entries(state.logs);
  const used = new Set();

  const rows = cycles.map((c) => {
    const days = daysOf(c);
    // Only this cycle's logs: dayKind reads nothing else and stays fast with years of data.
    const own = Object.fromEntries(logs.filter(([iso]) => iso >= toIso(c.start) && iso < toIso(c.start + days)));
    const kinds = kindsOf({ ...state, logs: own }, a, c.start, days, showFertile);
    const parts = [];
    for (const kind of kinds) {
      used.add(kind);
      if (parts.at(-1)?.kind === kind) parts.at(-1).days++;
      else parts.push({ kind, days: 1, name: KIND_NAMES[kind] });
    }
    const since = `Desde el ${fmtDate(c.start)} de ${new Date(c.start * 86400000).getUTCFullYear()}`;
    const facts = `Regla de ${fmtDays(c.periodLength)}. ${current(c) ? "Ciclo actual." : `Ciclo de ${fmtDays(c.length)}.`}`;
    const strip = phaseStrip(parts, {
      marker: current(c) && a.cycleDay !== null ? Math.min(a.cycleDay, days) - 1 : null,
      label: `${since}: ${parts.map((p) => `${p.name.toLowerCase()} ${fmtDays(p.days)}`).join(", ")}`,
    });
    strip.style.width = `${(days / scale) * 100}%`;
    return h("div", { class: "in-cycle" }, h("div", { class: "in-strong" }, since), muted(facts), strip);
  });

  return card(label("Historial de ciclos"),
    legend(["period", "predicted", "fertile", "ovulation", "rest"].filter((k) => used.has(k))),
    // Safety text: stays in sight wherever fertile days are drawn.
    (used.has("fertile") || used.has("ovulation")) &&
      muted("Los días fértiles y la ovulación son estimaciones. No es un método anticonceptivo: ningún día es seguro."),
    ...rows.slice(0, RECENT_STRIPS),
    rows.length > RECENT_STRIPS && fold(`Ciclos anteriores (${rows.length - RECENT_STRIPS})`, "history", ...rows.slice(RECENT_STRIPS)));
}

function lengthsOf(a) {
  const closed = a.cycles.filter((c) => c.length !== null);
  const lengths = closed.map((c) => c.length);
  const average = lengths.length ? Math.round(lengths.reduce((s, n) => s + n, 0) / lengths.length) : a.cycleLength;
  return { closed, lengths, average };
}

function hero(a, own) {
  const { closed, lengths, average } = lengthsOf(a);
  const unit = lengths.length ? "días de ciclo medio"
    : own ? "días de ciclo medio (según lo que indicaste)" : "días de ciclo medio (según su perfil)";
  return h("section", { class: "in-hero" },
    label(!lengths.length ? "Duración del ciclo" : own ? "Duración de tus últimos ciclos" : "Duración de los últimos ciclos"),
    h("p", { class: "in-figure" }, h("strong", {}, String(average)), h("span", {}, unit)),
    lengths.length > 0 && columns(closed.slice(-8).map((c) => {
      const d = new Date(c.start * 86400000);
      return {
        name: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`,
        value: c.length,
        description: `Ciclo del ${fmtDate(c.start)}: ${fmtDays(c.length)}`,
      };
    }), { average, unit: "días" }));
}

function regularityCard(a, ...extra) {
  const { lengths } = lengthsOf(a);
  const [heading, iconName] = lengths.length < 3 ? ["Aún faltan datos", "clock"]
    : a.irregular ? ["Ciclos irregulares", "activity"] : ["Ciclos bastante regulares", "circle_check"];
  const tile = (name, value) => h("div", {},
    h("dt", {}, name), h("dd", {}, String(value), h("span", {}, value === 1 ? " día" : " días")));
  return card(label("Regularidad"),
    h("div", { class: "in-heading" }, icon(iconName, 24), h("span", {}, heading)),
    h("dl", { class: "in-tiles" },
      tile("Regla media", a.periodLength),
      lengths.length > 0 && tile("Más corto", Math.min(...lengths)),
      lengths.length > 0 && tile("Más largo", Math.max(...lengths))),
    ...extra);
}

/**
 * Chart blocks of a shared cycle: length columns, stats and history strips. Wording is neutral, never "tu".
 * [a] is analyze(state) or null when the cycle is not shared. [fertile] false hides fertile days and ovulation.
 * [state] needs only profile and logs.
 */
export function analysisBlocks(state, a, { fertile = !isMinor(state?.profile ?? {}) } = {}) {
  if (!a) return [card(empty("eye_off", "No comparte su ciclo, así que no hay análisis."))];
  if (!a.cycles.length) return [card(empty("chart_column", "Todavía no hay reglas anotadas."))];
  const full = { profile: { method: "none", luteal_length: 14, ...state.profile }, logs: state.logs ?? {} };
  const showFertile = allowsFertile(full.profile, fertile);
  // Without permission for fertile days, ovulation is not revealed through the phase either.
  const phase = a.phase === "OVULATION" && !showFertile ? "mitad del ciclo" : PHASES[a.phase]?.toLowerCase();
  return [
    hero(a, false),
    regularityCard(a, muted(a.phase
      ? `Ahora: ${phase}. Confianza de las fechas: ${CONFIDENCE[a.confidence].toLowerCase()}.`
      : "Sin estimación ahora.")),
    historyCard(full, a, showFertile),
    muted(GUIDE),
  ];
}

const degrees = (v) => `${v.toFixed(1).replace(".", ",")} °C`;

/** Temperature line over phase shading. Tap, drag or use the arrow keys to read a record. */
function temperatureChart(points, kinds) {
  const values = points.map((p) => p[1]);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const low = min - 0.1;
  const high = max + 0.1;
  const first = points[0][0];
  const span = Math.max(points.at(-1)[0] - first, 1);
  const W = 316, H = 180, left = 34, right = 8, top = 8, bottom = 8;
  const x = (day) => left + 4 + ((W - left - right - 8) * (day - first)) / span;
  const y = (v) => top + (H - top - bottom) * (1 - (v - low) / (high - low));
  const chart = svg("svg", {
    class: "in-temp", viewBox: `0 0 ${W} ${H}`, role: "img", tabindex: "0",
    "aria-label": `Gráfica de temperatura de ${points.length} registros, entre ${degrees(min)} y ${degrees(max)}. Usa las flechas para leer cada registro.`,
  });

  // One band per run of days of the same phase.
  const step = x(first + 1) - x(first);
  for (let i = 0; i < kinds.length;) {
    let end = i + 1;
    while (kinds[end] === kinds[i]) end++;
    if (kinds[i] !== "rest") {
      const from = Math.max(x(first + i) - step / 2, left);
      const to = Math.min(x(first + end - 1) + step / 2, W - right);
      chart.append(svg("rect", { class: `in-band is-${kinds[i]}`, x: from, y: top, width: to - from, height: H - top - bottom }));
    }
    i = end;
  }
  for (const v of [high, (high + low) / 2, low]) {
    chart.append(svg("line", { class: "in-grid", x1: left, x2: W - right, y1: y(v), y2: y(v) }));
    const tick = svg("text", { class: "in-tick", x: left - 5, y: y(v) + 4, "text-anchor": "end" });
    tick.textContent = v.toFixed(1).replace(".", ",");
    chart.append(tick);
  }
  const cross = svg("line", { class: "in-cross", y1: top, y2: H - bottom, visibility: "hidden" });
  chart.append(cross, svg("polyline", { class: "in-line", points: points.map(([d, v]) => `${x(d)},${y(v)}`).join(" ") }));
  const dots = points.map(([d, v]) => svg("circle", { class: "in-dot", cx: x(d), cy: y(v), r: 4 }));
  chart.append(...dots);

  const note = h("p", { class: "muted chart-note", "aria-live": "polite" },
    `Máxima ${degrees(max)}, mínima ${degrees(min)}. Toca la gráfica.`);
  let selected = -1;
  const select = (i) => {
    selected = i;
    const [day, value] = points[i];
    cross.setAttribute("x1", x(day));
    cross.setAttribute("x2", x(day));
    cross.setAttribute("visibility", "visible");
    dots.forEach((dot, k) => dot.setAttribute("r", k === i ? 6 : 4));
    const kind = kinds[day - first];
    note.textContent = `${fmtDate(day)}: ${degrees(value)}${kind === "rest" ? "" : ` (${KIND_NAMES[kind].toLowerCase()})`}`;
  };
  const pick = (event) => {
    const box = chart.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * W;
    let best = 0;
    points.forEach(([d], i) => { if (Math.abs(x(d) - at) < Math.abs(x(points[best][0]) - at)) best = i; });
    select(best);
  };
  chart.addEventListener("click", pick);
  chart.addEventListener("pointermove", pick);
  chart.addEventListener("keydown", (e) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    select(selected < 0 ? points.length - 1 : Math.min(Math.max(selected + by, 0), points.length - 1));
  });

  return [
    chart,
    h("div", { class: "in-axis" }, h("span", {}, fmtDate(first)), h("span", {}, fmtDate(points.at(-1)[0]))),
    note,
  ];
}

export function insights(ctx) {
  const state = getState();
  const today = todayDay();
  const a = analyze(state, today);
  const temps = Object.values(state.logs)
    .filter((l) => l.bbt != null && toDay(l.day) > today - 45)
    .map((l) => [toDay(l.day), l.bbt])
    .sort((x, y) => x[0] - y[0]);
  const hormonal = HORMONAL.has(state.profile.method);
  const showFertile = allowsFertile(state.profile, !isMinor(state.profile));
  const page = h("div", { class: "page" }, title("Análisis"));

  if (!a.cycles.length) {
    page.append(
      card(empty("chart_column", "Anota tu regla y cómo te sientes. Con eso aparecen aquí la duración de tus ciclos y tus patrones.")),
      secondaryButton("Ir al calendario", { icon: "calendar", onclick: () => ctx.go("#/calendario") }),
    );
  } else {
    const { lengths } = lengthsOf(a);
    const text = lengths.length < 3 ? `Se necesitan al menos 3 ciclos completos. Llevas ${lengths.length}.`
      : a.irregular
        ? "La duración cambia bastante de un ciclo a otro, así que las fechas estimadas pueden fallar más. Es común en los primeros años, con estrés o cambios de peso. Si se mantiene, coméntalo con un profesional de salud."
        : "Tus ciclos duran parecido entre sí, lo que ayuda a estimar mejor.";
    let explanation = muted(text);
    if (lengths.length >= 3) {
      explanation = fold("Qué significa", "info", explanation);
      // The advice to see a professional starts in sight.
      explanation.open = a.irregular;
    }
    page.append(hero(a, true), regularityCard(a, explanation), historyCard(state, a, showFertile));
  }

  const merged = hormonal || isMinor(state.profile);
  const grid = heatmap(byPhase(state, a, merged), merged);
  page.append(card(label("Lo que más se repite por fase"),
    grid ?? muted("Anota síntomas y ánimo algunos días y verás qué suele pasarte en cada etapa."),
    grid && fold("Cómo leer la tabla", "info",
      muted("Cada número son las veces que anotaste ese síntoma o ánimo en esa fase. Cuanto más intenso el color, más veces."))));

  if (temps.length >= 2) {
    const first = temps[0][0];
    const kinds = kindsOf(state, a, first, temps.at(-1)[0] - first + 1, showFertile);
    const shaded = ["period", "predicted", "fertile", "ovulation"].filter((k) => kinds.includes(k));
    page.append(card(label("Temperatura basal, últimos 45 días"),
      shaded.length > 0 && legend(shaded),
      ...temperatureChart(temps, kinds),
      !hormonal && !isMinor(state.profile) && fold("Cómo leerla", "thermometer",
        muted("Una subida de unas décimas que se mantiene varios días suele aparecer después de ovular."))));
  }

  page.append(muted(GUIDE));
  return page;
}
