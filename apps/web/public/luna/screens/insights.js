// Port of screens/Insights.kt.
import { getState, Catalog } from "/luna/data.js";
import { analyze, todayDay, toDay, isMinor, HORMONAL, PHASES } from "/luna/engine.js";
import { h, title, label, muted, card, empty, secondaryButton, fmtDate, fmtDays } from "/luna/ui.js";

const PHASE_ORDER = ["MENSTRUAL", "FOLLICULAR", "OVULATION", "LUTEAL"];

/** Most frequent symptoms and moods per phase, placing each logged day inside its own cycle. */
function byPhase(state, a) {
  const counts = {};
  const hormonal = HORMONAL.has(state.profile.method);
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
      : hormonal ? "FOLLICULAR"
        : index < ovulation - 1 ? "FOLLICULAR"
          : index <= ovulation + 1 ? "OVULATION" : "LUTEAL";
    const map = (counts[phase] ??= new Map());
    const names = [
      ...log.symptoms.map((s) => Catalog.SYMPTOMS[s]),
      ...log.moods.map((m) => Catalog.MOODS[m]),
    ].filter(Boolean);
    for (const name of names) map.set(name, (map.get(name) ?? 0) + 1);
  }
  return PHASE_ORDER.filter((p) => counts[p]?.size)
    .map((p) => [p, [...counts[p]].sort((x, y) => y[1] - x[1]).slice(0, 4)]);
}

const stat = (name, value, unit) =>
  card(label(name), h("div", { class: "e-stat" }, String(value)), muted(unit));

function bar(name, fraction, value, tone, description, wide = false) {
  const width = Math.min(Math.max(fraction, 0.02), 1) * 100;
  return h("div", { class: `e-bar${wide ? " e-bar-wide" : ""}`, role: "img", "aria-label": description },
    h("span", { class: "e-bar-name" }, name),
    h("span", { class: "e-bar-track" }, h("span", { class: `e-bar-fill ${tone}`, style: `width:${width}%` })),
    h("span", { class: "e-bar-value" }, String(value)));
}

function svg(tag, attrs) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function temperatureChart(points) {
  const values = points.map((p) => p[1]);
  const low = Math.min(...values) - 0.1;
  const high = Math.max(...values) + 0.1;
  const first = points[0][0];
  const last = points.at(-1)[0];
  const span = Math.max(last - first, 1);
  const degrees = (v) => `${v.toFixed(1).replace(".", ",")} °C`;
  const W = 320, H = 120, pad = 4;
  const at = points.map(([day, value]) => [
    pad + ((W - 2 * pad) * (day - first)) / span,
    pad + (H - 2 * pad) * (1 - (value - low) / (high - low)),
  ]);
  const chart = svg("svg", {
    class: "e-chart", viewBox: `0 0 ${W} ${H}`, role: "img",
    "aria-label": `Gráfica de temperatura de ${points.length} registros, entre ${degrees(low + 0.1)} y ${degrees(high - 0.1)}`,
  });
  for (let i = 0; i <= 2; i++) chart.append(svg("line", { class: "e-grid", x1: 0, x2: W, y1: (H * i) / 2, y2: (H * i) / 2 }));
  chart.append(svg("polyline", { class: "e-line", points: at.map((p) => p.join(",")).join(" ") }));
  for (const [x, y] of at) chart.append(svg("circle", { class: "e-dot", cx: x, cy: y, r: 3 }));
  return [
    muted(`Máxima ${degrees(high - 0.1)}`),
    chart,
    muted(`Mínima ${degrees(low + 0.1)}`),
    h("div", { class: "e-between" }, muted(fmtDate(first)), muted(fmtDate(last))),
  ];
}

export function insights(ctx) {
  const state = getState();
  const today = todayDay();
  const a = analyze(state, today);
  const closed = a.cycles.filter((c) => c.length !== null);
  const lengths = closed.map((c) => c.length);
  const phases = byPhase(state, a);
  const temps = Object.values(state.logs)
    .filter((l) => l.bbt != null && toDay(l.day) > today - 45)
    .map((l) => [toDay(l.day), l.bbt])
    .sort((x, y) => x[0] - y[0]);
  const hormonal = HORMONAL.has(state.profile.method);
  const page = h("div", { class: "page" }, title("Análisis"));

  if (!a.cycles.length) {
    page.append(
      card(empty("chart_column", "Anota tu regla y cómo te sientes. Con eso aparecen aquí la duración de tus ciclos y tus patrones.")),
      secondaryButton("Ir al calendario", { icon: "calendar", onclick: () => ctx.go("#/calendario") }),
    );
  } else {
    const average = lengths.length
      ? Math.round(lengths.reduce((s, n) => s + n, 0) / lengths.length) : a.cycleLength;
    page.append(h("div", { class: "e-stats" },
      stat("Ciclo medio", average, lengths.length ? "días" : "días (según lo que indicaste)"),
      stat("Regla media", a.periodLength, "días")));
    if (lengths.length) {
      page.append(h("div", { class: "e-stats" },
        stat("Más corto", Math.min(...lengths), "días"),
        stat("Más largo", Math.max(...lengths), "días")));
    }
    const heading = lengths.length < 3 ? "Aún faltan datos"
      : a.irregular ? "Ciclos irregulares" : "Ciclos bastante regulares";
    const text = lengths.length < 3 ? `Se necesitan al menos 3 ciclos completos. Llevas ${lengths.length}.`
      : a.irregular
        ? "La duración cambia bastante de un ciclo a otro, así que las fechas estimadas pueden fallar más. Es común en los primeros años, con estrés o cambios de peso. Si se mantiene, coméntalo con un profesional de salud."
        : "Tus ciclos duran parecido entre sí, lo que ayuda a estimar mejor.";
    page.append(card(label("Regularidad"), h("div", { class: "e-heading" }, heading), muted(text)));

    if (lengths.length) {
      const recent = closed.slice(-8);
      const top = Math.max(1, ...recent.map((c) => c.length));
      page.append(card(label("Duración de tus últimos ciclos"), ...recent.map((c) => {
        const d = new Date(c.start * 86400000);
        return bar(`${d.getUTCDate()}/${d.getUTCMonth() + 1}`, c.length / top, c.length, "e-accent",
          `Ciclo del ${fmtDate(c.start)}: ${fmtDays(c.length)}`);
      })));
    }
  }

  if (temps.length >= 2) {
    page.append(card(label("Temperatura basal, últimos 45 días"), ...temperatureChart(temps),
      !hormonal && !isMinor(state.profile) &&
        muted("Una subida de unas décimas que se mantiene varios días suele aparecer después de ovular.")));
  }

  page.append(card(label("Lo que más se repite por fase"),
    !phases.length && muted("Anota síntomas y ánimo algunos días y verás qué suele pasarte en cada etapa."),
    ...phases.flatMap(([phase, items]) => {
      const top = items[0][1];
      return [
        h("strong", {}, hormonal && phase === "FOLLICULAR" ? "Resto del ciclo" : PHASES[phase]),
        ...items.map(([name, n]) => bar(name, n / top, n, "e-fertile", `${name}: ${n === 1 ? "1 vez" : `${n} veces`}`, true)),
      ];
    })));

  if (a.cycles.length) {
    page.append(card(label("Historial de ciclos"), ...a.cycles.slice(-24).reverse().map((c) =>
      h("div", {},
        h("div", { class: "e-strong" }, `Desde el ${fmtDate(c.start)} de ${new Date(c.start * 86400000).getUTCFullYear()}`),
        muted(`Regla de ${fmtDays(c.periodLength)}. ${c.length !== null ? `Ciclo de ${fmtDays(c.length)}.` : "Ciclo actual."}`)))));
  }
  page.append(muted("Estos datos son una guía, no un diagnóstico."));
  return page;
}
