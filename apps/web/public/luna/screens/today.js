// Today: cycle dial, next period, fertile window, alerts and quick actions.
import { analyze, dayKind, isMinor, adviceForPhase, toIso, todayDay, PHASES, CONFIDENCE, HORMONAL } from "/luna/engine.js";
import { getState, getLog, saveLog, getEnded, setEnded, Catalog } from "/luna/data.js";
import {
  h, icon, title, label, muted, card, empty, primaryButton, secondaryButton, iconButton, installHint, choices, multiChoices,
  fmtDate, fmtWeekday, fmtRange, fmtDays,
} from "/luna/ui.js";
import { svg, mark, legendItem } from "/luna/screens/calendar.js";
import { phaseStrip, gauge, fold } from "/luna/charts.js";
import { sharedWithMe } from "/luna/screens/companion.js";
import { inbox, sendToViewer } from "/luna/screens/notes.js";

/** True while asking which was the last day of bleeding. */
let asking = false;

/** Folds left open: every saved change redraws the screen and must not close them. */
const opened = new Set();
function keepOpen(details, key) {
  details.open = opened.has(key);
  details.addEventListener("toggle", () => (details.open ? opened.add(key) : opened.delete(key)));
  return details;
}

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function today(ctx) {
  const state = getState();
  const now = todayDay();
  const ended = getEnded();
  const a = analyze(state, now, ended);
  const profile = state.profile;
  const minor = isMinor(profile);
  const cycleDay = a.cycleDay;
  const open = a.bleeding ? a.periodStart : null;
  // She marked it as finished today: the engine still counts today as a bleeding day.
  const closed = open !== null && ended === open;
  const shareTitle = minor ? "Compartir con una persona de confianza" : "Compartir con tu pareja u otra persona";

  function started() {
    asking = false;
    setEnded(0);
    const log = getLog(toIso(now));
    if (log.flow < 2) saveLog({ ...log, flow: 3 });
    ctx.rerender();
  }

  function finished(start, last) {
    asking = false;
    setEnded(start);
    for (let day = start; day <= now; day++) {
      const log = getLog(toIso(day));
      if (day <= last && log.flow < 2) saveLog({ ...log, flow: 2 });
      if (day > last && log.flow > 0) saveLog({ ...log, flow: 0 });
    }
    ctx.rerender();
  }

  const ask = (value) => () => { asking = value; ctx.rerender(); };

  function periodAction() {
    if (open === null) return secondaryButton("Me vino la regla", { icon: "droplet", onclick: started });
    if (closed) return secondaryButton("Mi regla sigue", { icon: "droplet", onclick: started });
    if (!asking) return secondaryButton("Mi regla terminó", { icon: "check", onclick: ask(true) });
    const option = (text, last) => secondaryButton(text, { onclick: () => finished(open, last) });
    return card(
      h("strong", {}, "¿Cuál fue el último día de sangrado?"),
      option("Hoy", now),
      now > open ? option("Ayer", now - 1) : null,
      now - 1 > open ? option("Antier", now - 2) : null,
      secondaryButton("Cancelar", { icon: "x", onclick: ask(false) }));
  }

  const log = state.logs[toIso(now)];
  const logOptions = { icon: "notebook_pen", onclick: () => ctx.go(`#/dia/${toIso(now)}`) };
  const logTitle = log ? "Editar el registro de hoy" : "Registrar cómo estoy hoy";
  const tips = a.phase ? adviceForPhase(a.phase, minor) : [];

  // One tap each, saved at once; the full form stays one button below.
  function quickLog() {
    const today = () => getLog(toIso(now));
    const set = (patch) => saveLog({ ...today(), ...patch });
    const byIndex = (list) => Object.fromEntries(list.map((text, i) => [String(i), text]));
    const value = today();
    return keepOpen(fold("Registro rápido de hoy", "zap",
      h("strong", {}, "Sangrado"),
      choices(byIndex(Catalog.FLOW), String(value.flow), (v) => set({ flow: Number(v) })),
      h("strong", {}, "Dolor"),
      choices(byIndex(Catalog.PAIN), String(value.pain), (v) => set({ pain: Number(v) })),
      h("strong", {}, "Ánimo"),
      multiChoices(Catalog.MOODS, [...value.moods], (moods) => set({ moods })),
      muted("Se guarda al tocar.")), "quick");
  }

  const alerts = a.alerts.map((text) => card(h("div", { class: "note-line alert" }, icon("triangle_alert", 20, "Aviso"), h("span", {}, text))));
  const hasData = cycleDay !== null;
  const week = hasData ? weekStrip(ctx, state, a, now, minor) : null;
  const fertileShown = !minor && hasData && (a.fertile !== null || week.querySelector(".mark-fertile, .mark-ovulation") !== null);
  const logButton = (make) => make(logTitle, logOptions);
  // The question about the last day of bleeding takes the whole row.
  const action = hasData ? periodAction() : null;

  return h("div", { class: "page today" },
    h("div", { class: "row today-head" },
      h("div", { class: "grow" }, label(fmtWeekday(now)), title(`Hola, ${profile.name || "tú"}`)),
      iconButton("share_2", shareTitle, () => ctx.go("#/compartir"))),
    installHint(),
    inbox(),
    sharedWithMe(ctx),
    !hasData
      ? [
        empty("droplet", "Todavía no hay ninguna regla anotada. Cuando te llegue, márcala aquí; o anota la última en el calendario y Luna empezará a calcular tu ciclo."),
        primaryButton("Me vino la regla hoy", { icon: "droplet", onclick: started }),
        secondaryButton("Anotar una anterior", { icon: "calendar", onclick: () => ctx.go("#/calendario") }),
        alerts,
      ]
      : [
        h("div", { class: "today-hero" },
          dial(state, a, now, cycleDay, minor),
          legend(minor, a),
          cycleBar(state, a, now, cycleDay, minor),
          open !== null ? h("p", { class: "subhead today-bleeding" }, `Día ${now - open + 1} de sangrado`) : null),
        alerts,
        h("div", { class: asking ? "today-ask" : "today-actions" },
          action,
          asking ? null : logButton(primaryButton)),
        forecast(a, profile, minor, now, fertileShown),
        week,
      ],
    h("div", { class: "today-folds" },
      // Without a first period, marking it is the main action.
      quickLog(),
      tips.length
        ? keepOpen(fold("Para estos días", "leaf", tips.map((t) => h("div", { class: "note-line tip" }, icon("leaf", 18), h("span", {}, t)))), "tips")
        : null,
      hasData && a.phase !== null
        ? keepOpen(fold("Cómo leer estas fechas", "info",
          muted(`Confianza ${CONFIDENCE[a.confidence].toLowerCase()}. Mejora cuanto más ciclos anotes.`),
          !minor && a.fertile !== null ? muted("La ventana fértil es una estimación y puede moverse de un ciclo a otro.") : null), "dates")
        : null),
    !hasData || asking ? logButton(secondaryButton) : null,
    // Hidden by CSS while nobody sees her cycle.
    h("div", { class: "today-folds today-message" }, keepOpen(fold("Enviar un detalle", "message_circle", sendToViewer()), "message")),
    h("button", { type: "button", class: "entry today-share", onclick: () => ctx.go("#/compartir") },
      h("span", { class: "entry-icon" }, icon("heart_handshake", 24)),
      h("span", { class: "grow" }, h("strong", {}, shareTitle), muted("Tú eliges qué puede ver. También puedes ver lo que compartan contigo.")),
      icon("chevron_right", 20)));
}

const KINDS = { PERIOD: ["period", "Regla"], PREDICTED_PERIOD: ["predicted", "Regla estimada"], FERTILE: ["fertile", "Fértil"], OVULATION: ["ovulation", "Ovulación estimada"], NONE: ["rest", "Resto del ciclo"] };

/** The current cycle laid flat, with a marker on today. */
function cycleBar(state, a, now, cycleDay, minor) {
  const total = Math.min(Math.max(a.cycleLength, cycleDay, 1), 90);
  const first = now - (cycleDay - 1);
  const parts = [];
  for (let i = 0; i < total; i++) {
    let kind = dayKind(a, state, first + i);
    if (minor && kind === "FERTILE") kind = "NONE";
    const [cls, name] = KINDS[kind];
    if (parts.at(-1)?.kind === cls) parts.at(-1).days++;
    else parts.push({ kind: cls, name, days: 1 });
  }
  return h("div", { class: "today-bar" },
    phaseStrip(parts, { marker: Math.min(cycleDay, total) - 1, label: `Hoy es el día ${cycleDay} de un ciclo de unos ${a.cycleLength} días.` }),
    h("div", { class: "today-ends", "aria-hidden": "true" }, h("span", {}, "Día 1"), h("span", {}, `Día ${total}`)));
}

/** Gauges to the next period and, for adults without a hormonal method, to the fertile window. */
function forecast(a, profile, minor, now, fertileShown) {
  const hormonal = !minor && HORMONAL.has(profile.method);
  const columns = [nextPeriod(a, now), !minor && a.fertile !== null ? fertileColumn(a, now) : null].filter(Boolean);
  return h("section", { class: "today-forecast" },
    h("div", { class: columns.length > 1 ? "gauges" : "today-single" }, columns),
    hormonal && a.fertile === null
      ? muted(`Con tu método (${(Catalog.METHODS[profile.method] ?? "").toLowerCase()}) no se estima ventana fértil ni ovulación.`)
      : null,
    // Safety text: stays in sight wherever fertile days are drawn.
    fertileShown
      ? h("p", { class: "muted today-safety" }, profile.goal === "avoid"
        ? "Los días fértiles son una estimación y pueden moverse. No es un método anticonceptivo: ningún día es seguro."
        : "Los días fértiles son una estimación y pueden moverse. No es un método anticonceptivo.")
      : null);
}

function fertileColumn(a, now) {
  const { start, end } = a.fertile;
  const range = capital(fmtRange(a.fertile));
  const props = now < start
    ? { fraction: 1 - (start - now) / a.cycleLength, value: start - now, caption: start - now === 1 ? "día para la fértil" : "días para la fértil" }
    : now <= end
      ? { fraction: (now - start + 1) / (end - start + 1), value: "Hoy", caption: "ventana fértil" }
      : { fraction: 1, value: "Pasó", caption: "fértil de este ciclo" };
  return h("div", { class: "today-column" },
    gauge({ ...props, tone: "fertile", label: `Ventana fértil estimada ${fmtRange(a.fertile)}.` }),
    h("p", { class: "today-when" }, h("strong", {}, "Ventana fértil estimada"), h("span", {}, range)));
}

function nextPeriod(a, now) {
  if (a.phase === null) {
    return h("div", { class: "today-column" }, label("Próxima regla"), h("p", { class: "headline" }, "Estimaciones en pausa"), muted("Se reanudan cuando anotes una nueva regla."));
  }
  const days = a.daysToPeriod;
  const headline = a.late > 0 ? `Retraso de ${fmtDays(a.late)}`
    : days === null ? "Aún sin estimación"
      : days <= 0 ? "Puede llegar en cualquier momento"
        : days === 1 ? "Mañana, aproximadamente"
          : `En ${fmtDays(days)}, aproximadamente`;
  const props = a.late > 0 ? { fraction: 1, value: a.late, caption: a.late === 1 ? "día de retraso" : "días de retraso" }
    : days === null ? { fraction: 0, value: "?", caption: "sin estimación" }
      : days <= 0 ? { fraction: 1, value: "Ya", caption: "puede llegar" }
        : { fraction: 1 - days / a.cycleLength, value: days, caption: days === 1 ? "día para la regla" : "días para la regla" };
  const range = a.nextPeriod ? `Se espera ${fmtRange(a.nextPeriod)}.` : "";
  return h("div", { class: "today-column" },
    gauge({ ...props, tone: "period", label: `Próxima regla: ${headline}. ${range}` }),
    h("p", { class: "today-when" }, h("strong", {}, headline), range && h("span", {}, range)));
}

/** Three days back and three ahead; shape and color say what each one is. */
function weekStrip(ctx, state, a, now, minor) {
  const days = [];
  for (let day = now - 3; day <= now + 3; day++) {
    let kind = dayKind(a, state, day);
    if (minor && kind === "FERTILE") kind = "NONE";
    const iso = toIso(day);
    const logged = Boolean(state.logs[iso]);
    const [cls, name] = KINDS[kind];
    const spoken = fmtWeekday(day) + (day === now ? ", hoy" : "") + (kind === "NONE" ? "" : `, ${name.toLowerCase()}`) + (logged ? ", con registro" : "");
    days.push(h("button", { type: "button", class: `week-day is-${cls}${day === now ? " is-today" : ""}`, "aria-label": spoken, "aria-current": day === now ? "date" : undefined, onclick: () => ctx.go(`#/dia/${iso}`) },
      h("span", { class: "week-name", "aria-hidden": "true" }, fmtWeekday(day).slice(0, 2)),
      h("span", { class: "week-num", "aria-hidden": "true" },
        kind === "NONE" ? null : mark(cls === "predicted" ? "PREDICTED" : kind),
        h("span", {}, String(new Date(day * 86400000).getUTCDate()))),
      h("span", { class: logged ? "week-log" : "week-log is-empty", "aria-hidden": "true" })));
  }
  return h("section", { class: "today-week" }, label("Estos días"), h("div", { class: "week" }, days));
}

/** One mark per day of the current cycle, like the face of a paper dial. */
/** [hide] leaves fertile days and ovulation out of a shared dial that may not show them. */
export function dial(state, a, now, cycleDay, minor, { hide = false, whose = "tu" } = {}) {
  const total = Math.min(Math.max(a.cycleLength, cycleDay, 1), 90);
  const first = now - (cycleDay - 1);
  // No phase while predictions are paused (positive test or no period for months).
  const phase = hide && a.phase === "OVULATION" ? "Mitad del ciclo" : a.phase ? PHASES[a.phase] : "En pausa";
  const mid = 160;
  const outer = 152;
  const inner = outer - 24;
  const band = (outer + inner) / 2;
  const root = svg("svg", { viewBox: "0 0 320 320", "aria-hidden": "true" });
  const at = (i, r) => {
    const angle = ((-90 + (360 * (i + 0.5)) / total) * Math.PI) / 180;
    return [mid + r * Math.cos(angle), mid + r * Math.sin(angle)];
  };
  const line = (cls, i, from, to, width) => {
    const [x1, y1] = at(i, from);
    const [x2, y2] = at(i, to);
    root.append(svg("line", { class: cls, x1, y1, x2, y2, "stroke-width": width }));
  };
  const dot = (cls, i, r, radius) => {
    const [cx, cy] = at(i, r);
    root.append(svg("circle", { class: cls, cx, cy, r: radius }));
  };

  root.append(svg("circle", { class: "dial-rim", cx: mid, cy: mid, r: inner - 10 }));
  const width = Math.min(((2 * Math.PI * band) / total) * 0.55, 9);
  for (let i = 0; i < total; i++) {
    let kind = dayKind(a, state, first + i);
    if (hide && (kind === "FERTILE" || kind === "OVULATION")) kind = "NONE";
    if (kind === "PERIOD") line("dial-period", i, inner, outer, width);
    else if (kind === "PREDICTED_PERIOD") {
      dot("dial-predicted", i, outer, width / 2);
      dot("dial-predicted", i, inner, width / 2);
    } else if (kind === "OVULATION") dot("dial-ovulation", i, band, width * 0.9);
    else if (kind === "FERTILE") {
      if (minor) line("dial-hidden", i, band - 4, band + 4, 2);
      else line("dial-fertile", i, band - 2, outer, width);
    } else line("dial-none", i, band - 4, band + 4, 2);
  }
  // Today: a pointer inside the ring.
  const here = Math.min(cycleDay, total) - 1;
  line("dial-pointer", here, inner - 22, inner - 6, 3);
  dot("dial-today", here, inner - 10, 6);

  return h("div", { class: "dial", role: "img", "aria-label": `Día ${cycleDay} de ${whose} ciclo, ${fmtDate(now)}. ${phase}.` },
    root,
    h("div", { class: "dial-text", "aria-hidden": "true" },
      label("Día del ciclo"),
      h("span", { class: "dial-number" }, String(cycleDay)),
      h("span", { class: "dial-phase" }, phase)));
}

export const legend = (minor, a) =>
  h("div", { class: "legend legend-center" },
    legendItem("PERIOD", "Regla"),
    a.nextPeriodDay !== null || a.bleeding ? legendItem("PREDICTED", "Regla estimada") : null,
    !minor && a.fertile !== null ? legendItem("FERTILE", "Fértil") : null,
    a.ovulation !== null ? legendItem("OVULATION", "Ovulación estimada") : null);
