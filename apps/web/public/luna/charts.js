// Shared SVG and HTML pieces for the visual screens. No libraries. Styles live in charts.css.
import { h, icon } from "/luna/ui.js";

const NS = "http://www.w3.org/2000/svg";
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, v);
  el.append(...children.filter(Boolean));
  return el;
}

/** A horizontal strip split in parts. parts: [{ kind: "period"|"fertile"|"ovulation"|"rest"|"predicted", days, name }].
 *  marker: day index (0-based) to point at, or null. */
export function phaseStrip(parts, { marker = null, label } = {}) {
  const total = parts.reduce((s, p) => s + p.days, 0) || 1;
  return h("div", { class: "strip", role: "img", "aria-label": label },
    parts.filter((p) => p.days > 0).map((p) => h("span", { class: `strip-part is-${p.kind}`, style: `flex-grow:${p.days}`, title: `${p.name}: ${p.days} d` })),
    marker !== null && h("span", { class: "strip-marker", style: `left:${(Math.min(marker + 0.5, total) / total) * 100}%` }));
}

/** A round gauge with a big value in the middle. fraction 0..1. tone: accent|period|fertile|ovulation. */
export function gauge({ fraction, value, caption, tone = "accent", label }) {
  const R = 42, C = 2 * Math.PI * R;
  const f = Math.min(Math.max(fraction, 0), 1);
  return h("figure", { class: `gauge tone-${tone}`, role: "img", "aria-label": label },
    svg("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" },
      svg("circle", { class: "gauge-track", cx: 50, cy: 50, r: R }),
      f > 0 && svg("circle", { class: "gauge-fill", cx: 50, cy: 50, r: R, "stroke-dasharray": `${f * C} ${C}`, transform: "rotate(-90 50 50)" })),
    h("span", { class: "gauge-value", "aria-hidden": "true" }, String(value)),
    h("figcaption", { "aria-hidden": "true" }, caption));
}

/** Vertical columns with an optional average line. items: [{ name, value, description }].
 *  Tapping a column shows its description under the chart. */
export function columns(items, { average = null, unit = "" } = {}) {
  const top = Math.max(1, average ?? 0, ...items.map((i) => i.value));
  const note = h("p", { class: "muted chart-note", "aria-live": "polite" },
    average !== null ? `Línea: promedio de ${average} ${unit}. Toca una columna.` : "Toca una columna.");
  const plot = h("div", { class: "columns" },
    items.map((i) => h("button", { type: "button", class: "column", "aria-label": i.description, onclick: () => { note.textContent = i.description; } },
      h("span", { class: "column-value" }, String(i.value)),
      h("span", { class: "column-track" }, h("span", { class: "column-bar", style: `height:${Math.max((i.value / top) * 100, 3)}%` })),
      h("span", { class: "column-name" }, i.name))),
    average !== null && h("span", { class: "columns-average", style: `bottom:calc(20px + (100% - 40px) * ${average / top})`, "aria-hidden": "true" }));
  return h("div", { class: "chart" }, plot, note);
}

/** A collapsed block: keeps long text and secondary forms out of sight until asked. */
export function fold(summary, iconName, ...content) {
  return h("details", { class: "fold" },
    h("summary", null, icon(iconName, 20), h("span", { class: "grow" }, summary), icon("chevron_down", 20)),
    h("div", { class: "fold-body" }, ...content));
}
