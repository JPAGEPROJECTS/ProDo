// Month calendar. Also owns the day marks, shared with the legend on the today screen.
import { analyze, dayKind, isMinor, toIso, toDay, todayDay } from "/luna/engine.js";
import { getState, getEnded, Catalog } from "/luna/data.js";
import { h, icon, title, muted, card, iconButton, primaryButton, secondaryButton, fmtDate, fmtWeekday, fmtMonth } from "/luna/ui.js";
import { phaseStrip, fold } from "/luna/charts.js";
import { onSwipe } from "/luna/gestures.js";

const SVG = "http://www.w3.org/2000/svg";

export function svg(tag, attrs = {}) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/** PERIOD, PREDICTED, FERTILE, OVULATION, LOGGED or TODAY. Shape tells them apart, not only color. */
export function mark(kind, className = "") {
  const el = svg("svg", { viewBox: "0 0 36 36", class: `mark mark-${kind.toLowerCase()} ${className}`, "aria-hidden": "true" });
  const circle = (r) => el.append(svg("circle", { cx: 18, cy: 18, r }));
  if (kind === "PERIOD" || kind === "LOGGED") circle(18);
  else if (kind === "PREDICTED") circle(17);
  else if (kind === "FERTILE") el.append(svg("line", { x1: 5, y1: 34, x2: 31, y2: 34 }));
  else if (kind === "OVULATION") { circle(16.5); circle(11.5); }
  else el.append(svg("rect", { x: 1, y: 1, width: 34, height: 34, rx: 8 }));
  return el;
}

export const legendItem = (kind, text) => h("span", { class: "legend-item" }, mark(kind), h("span", { class: "muted" }, text));

const SPOKEN = { PERIOD: ", regla", PREDICTED_PERIOD: ", regla estimada", FERTILE: ", fértil estimado", OVULATION: ", ovulación estimada" };
const KIND_NAME = { PERIOD: "Regla", PREDICTED_PERIOD: "Regla estimada", FERTILE: "Fértil (estimado)", OVULATION: "Ovulación (estimada)" };
const STRIP = {
  PERIOD: ["period", "Regla"], PREDICTED_PERIOD: ["predicted", "Regla estimada"], FERTILE: ["fertile", "Fértil estimado"],
  OVULATION: ["ovulation", "Ovulación estimada"], NONE: ["rest", "Sin marca"],
};
const MOOD_ICON = { happy: "smile", calm: "smile", energetic: "smile", sad: "frown", anxious: "frown", irritable: "frown", sensitive: "meh", tired: "meh" };

/** Months away from the current one and the chosen day; both kept across re-renders. */
let offset = 0;
let selected = null;

const chip = (iconName, text, tone = "") => h("span", { class: `cal-chip ${tone}` }, icon(iconName, 16), h("span", {}, text));

/** Something logged that neither the bands nor the pain and mood icons already show. */
const hasOther = (log) => log.flow === 1 || log.symptoms?.length || log.mucus || log.bbt != null ||
  log.lh_test || log.pregnancy_test || log.pill_taken || log.note;

export function calendar(ctx) {
  const state = getState();
  const today = todayDay();
  const a = analyze(state, today, getEnded());
  const minor = isMinor(state.profile);
  const relations = minor ? [] : state.intimacies;
  const related = new Set(relations.map((i) => i.day));

  const now = new Date(today * 86400000);
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  const firstDay = toDay(first.toISOString().slice(0, 10));
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const inMonth = (day) => day >= firstDay && day < firstDay + count;
  if (selected === null || !inMonth(selected)) selected = inMonth(today) ? today : null;

  const cache = new Map();
  const kindAt = (day) => {
    if (!cache.has(day)) {
      const kind = dayKind(a, state, day);
      cache.set(day, minor && kind === "FERTILE" ? "NONE" : kind);
    }
    return cache.get(day);
  };
  /** The band a day belongs to. Ovulation only sits on a band inside a fertile window. */
  const bandAt = (day) => {
    const kind = kindAt(day);
    if (kind === "PERIOD") return "period";
    if (kind === "PREDICTED_PERIOD") return "predicted";
    if (kind === "FERTILE") return "fertile";
    if (kind === "OVULATION" && (kindAt(day - 1) === "FERTILE" || kindAt(day + 1) === "FERTILE")) return "fertile";
    return null;
  };

  const move = (n) => { offset = n; ctx.rerender(); };
  const panel = h("section", { class: "card cal-detail", id: "cal-detail", "aria-live": "polite" });
  const buttons = new Map();

  function showDetail() {
    for (const [day, button] of buttons) button.setAttribute("aria-pressed", String(day === selected));
    if (selected === null) {
      panel.replaceChildren(h("p", { class: "cal-hint muted" }, icon("calendar_days", 20), h("span", {}, "Toca un día para ver o anotar.")));
      return;
    }
    const day = selected;
    const iso = toIso(day);
    const kind = kindAt(day);
    const log = state.logs[iso];
    const chips = [];
    if (log) {
      if (log.flow > 0) chips.push(chip("droplet", `Sangrado: ${Catalog.FLOW[log.flow].toLowerCase()}`, "is-period"));
      if (log.pain > 0) chips.push(chip("zap", `Dolor ${Catalog.PAIN[log.pain].toLowerCase()}`));
      for (const m of log.moods ?? []) chips.push(chip(MOOD_ICON[m] ?? "meh", Catalog.MOODS[m] ?? m));
      for (const s of log.symptoms ?? []) chips.push(chip("activity", Catalog.SYMPTOMS[s] ?? s));
      if (log.bbt != null) chips.push(chip("thermometer", `${String(log.bbt).replace(".", ",")} °C`));
      if (log.pill_taken) chips.push(chip("pill", "Pastilla tomada"));
      if (log.note) chips.push(chip("notebook_pen", "Con nota"));
    }
    const times = relations.filter((i) => i.day === iso).length;
    if (times) chips.push(chip("heart", times === 1 ? "Relaciones" : `Relaciones: ${times}`, "is-accent"));
    const future = day > today;

    panel.replaceChildren(...[
      h("div", { class: "cal-detail-head" },
        h("h3", {}, fmtWeekday(day)),
        KIND_NAME[kind] ? h("span", { class: "cal-kind" }, swatch(kind), KIND_NAME[kind]) : null),
      chips.length ? h("div", { class: "cal-chips" }, chips)
        : muted(future ? "Podrás anotar este día cuando llegue." : log ? "Día con registro." : "Sin anotaciones."),
      (future ? secondaryButton : primaryButton)(future ? "Ver el día" : "Abrir el día",
        { icon: future ? "eye" : "notebook_pen", onclick: () => ctx.go(`#/dia/${iso}`) }),
    ].filter(Boolean));
  }

  const grid = h("div", { class: "cal-grid" },
    ["L", "M", "M", "J", "V", "S", "D"].map((d) => h("span", { class: "cal-head", "aria-hidden": "true" }, d)),
    Array.from({ length: lead }, () => h("span", {})));

  const parts = [];
  const totals = { period: 0, predicted: 0, logs: 0, ovulation: [] };

  for (let n = 0; n < count; n++) {
    const day = firstDay + n;
    const iso = toIso(day);
    const kind = kindAt(day);
    const log = state.logs[iso];
    const spoken = fmtDate(day) + (day === today ? ", hoy" : "") + (SPOKEN[kind] ?? "") +
      (log ? ", con registro" : "") + (log?.pain > 0 ? ", con dolor" : "") +
      (log?.moods?.length ? ", ánimo anotado" : "") + (related.has(iso) ? ", relaciones anotadas" : "");

    if (kind === "PERIOD") totals.period++;
    if (kind === "PREDICTED_PERIOD") totals.predicted++;
    if (kind === "OVULATION") totals.ovulation.push(n + 1);
    if (log) totals.logs++;
    const [stripKind, stripName] = STRIP[kind];
    if (parts.at(-1)?.kind === stripKind) parts.at(-1).days++;
    else parts.push({ kind: stripKind, name: stripName, days: 1 });

    const band = bandAt(day);
    const marks = [
      log?.pain > 0 ? h("span", { class: "cal-ico" }, icon("zap", 12)) : null,
      log?.moods?.length ? h("span", { class: "cal-ico" }, icon(MOOD_ICON[log.moods[0]] ?? "meh", 12)) : null,
      related.has(iso) ? h("span", { class: "cal-ico is-accent" }, icon("heart", 12)) : null,
    ].filter(Boolean);
    if (!marks.length && log && hasOther(log)) marks.push(h("span", { class: "cal-dot" }));

    const button = h("button", {
      type: "button",
      class: `cal-day kind-${kind.toLowerCase()}${day === today ? " is-today" : ""}`,
      "aria-label": spoken,
      "aria-controls": "cal-detail",
      onclick: () => {
        selected = day;
        showDetail();
        panel.scrollIntoView({ block: "nearest" });
      },
    },
      band ? h("span", {
        class: `cal-band band-${band}${bandAt(day - 1) !== band ? " is-start" : ""}${bandAt(day + 1) !== band ? " is-end" : ""}`,
      }) : null,
      kind === "OVULATION" ? h("span", { class: "cal-ring" }) : null,
      h("span", { class: "cal-num" }, String(n + 1)),
      h("span", { class: "cal-marks" }, marks));
    buttons.set(day, button);
    grid.append(button);
  }

  showDetail();
  onSwipe(grid, () => move(offset + 1), () => move(offset - 1));

  const stat = (value, name) => h("div", { class: "cal-stat" },
    h("span", { class: "cal-stat-value" }, value), h("span", { class: "cal-stat-name" }, name));
  const spokenSummary = `Resumen del mes: ${totals.period} días de regla, ${totals.predicted} de regla estimada, ${totals.logs} con registro.`;
  const summary = h("section", { class: "cal-summary", "aria-label": "Resumen del mes" },
    phaseStrip(parts, { marker: inMonth(today) ? today - firstDay : null, label: spokenSummary }),
    h("div", { class: "cal-stats" },
      stat(totals.period, "Regla"),
      stat(totals.predicted, "Estimada"),
      minor ? null : stat(totals.ovulation.length
        ? [h("span", { class: "cal-stat-unit" }, "día "), totals.ovulation.join(", ")] : "—", "Ovulación"),
      stat(totals.logs, "Registros")));

  const key = (sample, text) => h("span", { class: "legend-item" }, sample, h("span", { class: "muted" }, text));
  const keyIcon = (iconName, tone = "") => h("span", { class: `cal-ico ${tone}` }, icon(iconName, 16));

  return h("div", { class: "page cal-page" },
    title("Calendario"),
    h("div", { class: "row cal-nav" },
      iconButton("chevron_left", "Mes anterior", () => move(offset - 1)),
      h("h2", { class: "cal-month grow" }, fmtMonth(firstDay)),
      iconButton("chevron_right", "Mes siguiente", () => move(offset + 1))),
    summary,
    grid,
    panel,
    offset !== 0 ? secondaryButton("Volver a este mes", { icon: "calendar", onclick: () => move(0) }) : null,
    fold("Qué significa cada marca", "info",
      h("div", { class: "legend cal-legend" },
        key(swatch("PERIOD"), "Regla anotada"),
        key(swatch("PREDICTED_PERIOD"), "Regla estimada"),
        minor ? null : key(swatch("FERTILE"), "Fértil (estimado)"),
        key(swatch("OVULATION"), "Ovulación (estimada)"),
        key(mark("TODAY"), "Hoy"),
        key(keyIcon("zap"), "Dolor"),
        key(keyIcon("smile"), "Ánimo"),
        key(h("span", { class: "cal-dot" }), "Otro registro"),
        minor ? null : key(keyIcon("heart", "is-accent"), "Relaciones"))),
    muted(minor ? "Las fechas futuras son estimaciones." : "Las fechas futuras son estimaciones. Ningún día es seguro frente a un embarazo."));
}

/** A small sample of a band or ring, as drawn in the grid. */
function swatch(kind) {
  if (kind === "OVULATION") return h("span", { class: "cal-swatch swatch-ovulation", "aria-hidden": "true" });
  const band = kind === "PERIOD" ? "period" : kind === "PREDICTED_PERIOD" ? "predicted" : "fertile";
  return h("span", { class: `cal-swatch cal-band band-${band} is-start is-end`, "aria-hidden": "true" });
}
