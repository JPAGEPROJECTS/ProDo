// Month calendar. Also owns the day marks, shared with the legend on the today screen.
import { analyze, dayKind, isMinor, toIso, toDay, todayDay } from "/luna/engine.js";
import { getState, getEnded } from "/luna/data.js";
import { h, icon, title, label, muted, card, iconButton, secondaryButton, fmtDate, fmtMonth } from "/luna/ui.js";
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

const SHAPE = { PERIOD: "PERIOD", PREDICTED_PERIOD: "PREDICTED", FERTILE: "FERTILE", OVULATION: "OVULATION" };
const SPOKEN = { PERIOD: ", regla", PREDICTED_PERIOD: ", regla estimada", FERTILE: ", fértil estimado", OVULATION: ", ovulación estimada" };

/** Months away from the current one; kept across re-renders. */
let offset = 0;

export function calendar(ctx) {
  const state = getState();
  const today = todayDay();
  const a = analyze(state, today, getEnded());
  const minor = isMinor(state.profile);
  const related = new Set(minor ? [] : state.intimacies.map((i) => i.day));

  const now = new Date(today * 86400000);
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  const firstDay = toDay(first.toISOString().slice(0, 10));
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;

  const move = (n) => { offset = n; ctx.rerender(); };
  const grid = h("div", { class: "cal-grid" },
    ["L", "M", "M", "J", "V", "S", "D"].map((d) => h("span", { class: "cal-head", "aria-hidden": "true" }, d)),
    Array.from({ length: lead }, () => h("span", {})));

  for (let n = 0; n < count; n++) {
    const day = firstDay + n;
    const iso = toIso(day);
    let kind = dayKind(a, state, day);
    if (minor && kind === "FERTILE") kind = "NONE";
    const logged = Boolean(state.logs[iso]);
    const spoken = fmtDate(day) + (day === today ? ", hoy" : "") + (SPOKEN[kind] ?? "") +
      (logged ? ", con registro" : "") + (related.has(iso) ? ", relaciones anotadas" : "");
    grid.append(h("button", {
      type: "button",
      class: `cal-day kind-${kind.toLowerCase()}${day === today ? " is-today" : ""}`,
      "aria-label": spoken,
      onclick: () => ctx.go(`#/dia/${iso}`),
    },
      day === today ? mark("TODAY", "cal-today") : null,
      h("span", { class: "cal-num" }, SHAPE[kind] ? mark(SHAPE[kind]) : null, h("span", {}, String(n + 1))),
      logged ? mark("LOGGED", "cal-logged") : null,
      related.has(iso) ? h("span", { class: "cal-heart" }, icon("heart", 11)) : null));
  }

  onSwipe(grid, () => move(offset + 1), () => move(offset - 1));

  return h("div", { class: "page" },
    title("Calendario"),
    h("div", { class: "row cal-nav" },
      iconButton("chevron_left", "Mes anterior", () => move(offset - 1)),
      h("h2", { class: "cal-month grow" }, fmtMonth(firstDay)),
      iconButton("chevron_right", "Mes siguiente", () => move(offset + 1))),
    grid,
    offset !== 0 ? secondaryButton("Volver a este mes", { icon: "calendar", onclick: () => move(0) }) : null,
    card(
      label("Qué significa cada marca"),
      h("div", { class: "legend" },
        legendItem("PERIOD", "Regla anotada"),
        legendItem("PREDICTED", "Regla estimada"),
        minor ? null : legendItem("FERTILE", "Fértil (estimado)"),
        legendItem("OVULATION", "Ovulación (estimada)"),
        legendItem("LOGGED", "Con registro"),
        legendItem("TODAY", "Hoy"),
        minor ? null : h("span", { class: "legend-item" }, h("span", { class: "legend-heart" }, icon("heart", 14)), h("span", { class: "muted" }, "Relaciones"))),
      muted(minor ? "Las fechas futuras son estimaciones." : "Las fechas futuras son estimaciones. Ningún día es seguro frente a un embarazo.")),
    muted("Toca un día para ver o anotar."));
}
