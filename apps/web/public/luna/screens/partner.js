// Port of screens/Partner.kt: read-only view of what someone shares with me.
import { getState, emptyLog, sharedView, Catalog } from "/luna/data.js";
import { dial, legend } from "/luna/screens/today.js";
import { dayEditor, dayForm, relationForm, relationsList, cycleStrip } from "/luna/screens/shared-tools.js";
import { analysisBlocks } from "/luna/screens/insights.js";
import { gauge, fold } from "/luna/charts.js";
import { analyze, dayKind, todayDay, toIso, ageOf, adviceForPartner, PHASES, CONFIDENCE } from "/luna/engine.js";
import {
  h, icon, label, muted, card, header, empty, secondaryButton, iconButton, fmtDate, fmtMonth,
} from "/luna/ui.js";

const OFFLINE = "Sin conexión. Inténtalo de nuevo.";
/** Last view of each share, so changing tabs does not start from a blank screen. */
const cache = new Map();
const KIND_NAMES = {
  PERIOD: ", regla", PREDICTED_PERIOD: ", regla estimada", FERTILE: ", fértil estimado",
  OVULATION: ", ovulación estimada", NONE: "",
};

/** Fills what was not shared with neutral defaults, so the engine never sees missing fields. */
function complete(state) {
  return {
    profile: {
      name: "", birth_date: null, cycle_length: 28, period_length: 5, luteal_length: 14, goal: "track",
      method: "none", onboarded: false, ...state.profile,
    },
    logs: Object.fromEntries(Object.entries(state.logs ?? {}).map(([iso, log]) => [iso, { ...emptyLog(iso), ...log }])),
    intimacies: state.intimacies ?? [],
    outbox: [],
  };
}

/** [part] is "summary" or "calendar" for the companion tabs; [heading] replaces the back header.
 *  [message] builds the form to write to the other person. */
export function partner(ctx, shareId, { part = "all", heading, message } = {}) {
  const page = h("div", { class: "page" });
  const today = todayDay();
  const now = new Date(today * 86400000);
  let view = cache.get(shareId) ?? null;
  let state = view && complete(view.state);
  let error = null;
  let loading = false;
  let month = { y: now.getUTCFullYear(), m: now.getUTCMonth() };
  let selected = today;

  /** Ring first, then the strip and the countdowns. Dates stay as short lines under them. */
  function summary(a, showFertile) {
    const out = [];
    if (a.cycleDay !== null) {
      const ring = dial(state, a, today, a.cycleDay, !showFertile, { hide: !showFertile, whose: "su" });
      const keys = legend(!showFertile, showFertile ? a : { ...a, ovulation: null });
      ring.classList.add("p-dial");
      keys.classList.add("p-legend");
      out.push(ring, keys);
    }
    if (!a.phase) {
      out.push(card(muted(a.cycleDay === null ? "Todavía no hay un periodo registrado." : "Por ahora no hay una estimación para mostrar.")));
      return out;
    }
    const next = a.nextPeriod;
    const fertile = showFertile ? a.fertile : null;
    const share = (days) => 1 - days / Math.max(a.cycleLength, 1);
    const inDays = (n) => `en ${n} ${n === 1 ? "día" : "días"}`;
    const gauges = [];
    if (next) {
      const days = a.daysToPeriod;
      gauges.push(a.late > 0
        ? gauge({ fraction: 1, value: a.late, caption: `${a.late === 1 ? "día" : "días"} de retraso`, tone: "period", label: `Regla con ${a.late} días de retraso` })
        : gauge({
          fraction: share(days), value: days === 0 ? "Ya" : days, tone: "period",
          caption: days === 0 ? "regla esperada" : `${days === 1 ? "día" : "días"} para la regla`,
          label: days === 0 ? "La regla se espera ya" : `Próxima regla ${inDays(days)}, aproximadamente`,
        }));
    }
    if (fertile && fertile.end >= today) {
      const days = Math.max(fertile.start - today, 0);
      gauges.push(gauge({
        fraction: days ? share(days) : 1, value: days || "Hoy", tone: "fertile",
        caption: days ? `${days === 1 ? "día" : "días"} para la fértil` : "ventana fértil",
        label: days ? `Ventana fértil estimada ${inDays(days)}` : "Hoy está en la ventana fértil estimada",
      }));
    }
    const fact = (name, text) => h("div", { class: "p-fact" }, label(name), h("span", {}, text));
    out.push(card(
      cycleStrip(state, a, showFertile),
      muted(`Día ${a.cycleDay} de un ciclo de unos ${a.cycleLength} días`),
      gauges.length > 0 && h("div", { class: "gauges" }, gauges),
      next && fact("Próxima regla", a.late > 0 ? `Con ${a.late} ${a.late === 1 ? "día" : "días"} de retraso`
        : next.start === next.end ? `Hacia el ${fmtDate(next.start)}`
          : `Entre el ${fmtDate(next.start)} y el ${fmtDate(next.end)}`),
      fertile && fact("Ventana fértil estimada", `Del ${fmtDate(fertile.start)} al ${fmtDate(fertile.end)}`),
      fertile && muted("Es una estimación. No sirve para evitar un embarazo."),
      next && muted(`Confianza de la estimación: ${CONFIDENCE[a.confidence].toLowerCase()}`)));
    return out;
  }

  function tipsFold(a, showFertile) {
    if (!a.phase) return null;
    const tips = adviceForPartner(a.phase === "OVULATION" && !showFertile ? "FOLLICULAR" : a.phase);
    return tips.length > 0 && fold("Cómo acompañar", "heart_handshake",
      ...tips.map((tip) => h("div", { class: "e-tip" }, icon("heart_handshake", 20), h("span", {}, tip))));
  }

  /** A row of big buttons; each opens its form underneath, one at a time. */
  function actions(list) {
    if (!list.length) return null;
    const panel = h("div", { hidden: true });
    let open = null;
    const close = () => {
      open?.setAttribute("aria-expanded", "false");
      open = null;
      panel.hidden = true;
      panel.replaceChildren();
    };
    const buttons = list.map(([text, iconName, build]) => {
      const button = h("button", {
        type: "button", class: "p-action", "aria-expanded": "false",
        onclick: () => {
          const was = open === button;
          close();
          if (was) return;
          open = button;
          button.setAttribute("aria-expanded", "true");
          panel.hidden = false;
          panel.replaceChildren(build(() => {
            close();
            button.focus();
          }));
          panel.scrollIntoView({ block: "nearest" });
        },
      }, icon(iconName, 24), h("span", {}, text));
      return button;
    });
    return h("div", { class: "stack" }, h("div", { class: "p-actions" }, buttons), panel);
  }

  function calendar(a, showFertile) {
    const first = Date.UTC(month.y, month.m, 1) / 86400000;
    const length = new Date(Date.UTC(month.y, month.m + 1, 0)).getUTCDate();
    const blanks = (new Date(first * 86400000).getUTCDay() + 6) % 7;
    const move = (by) => {
      const d = new Date(Date.UTC(month.y, month.m + by, 1));
      month = { y: d.getUTCFullYear(), m: d.getUTCMonth() };
      draw(by < 0 ? "Mes anterior" : "Mes siguiente");
    };
    const kindOf = (day) => {
      const kind = a ? dayKind(a, state, day) : "NONE";
      return !showFertile && (kind === "FERTILE" || kind === "OVULATION") ? "NONE" : kind;
    };
    // Ovulation sits inside the fertile window, so both belong to the same band.
    const bandOf = (kind) => (kind === "OVULATION" ? "FERTILE" : kind);
    const cells = [];
    for (const d of ["L", "M", "M", "J", "V", "S", "D"]) cells.push(h("span", { class: "p-dow", "aria-hidden": "true" }, d));
    for (let i = 0; i < blanks; i++) cells.push(h("span"));
    for (let i = 0; i < length; i++) {
      const day = first + i;
      const kind = kindOf(day);
      const band = bandOf(kind);
      const column = (blanks + i) % 7;
      cells.push(h("button", {
        type: "button",
        class: ["p-day", `is-${kind.toLowerCase()}`, band !== "NONE" && `in-${band.toLowerCase()}`,
          (column === 0 || bandOf(kindOf(day - 1)) !== band) && "band-start",
          (column === 6 || bandOf(kindOf(day + 1)) !== band) && "band-end",
          day === today && "is-today", day === selected && "is-selected"]
          .filter(Boolean).join(" "),
        "aria-label": fmtDate(day) + KIND_NAMES[kind],
        "aria-pressed": String(day === selected),
        "data-day": String(day),
        onclick: () => {
          selected = day;
          draw(day);
        },
      }, h("span", {}, String(i + 1))));
    }
    return [
      h("div", { class: "e-month" },
        iconButton("chevron_left", "Mes anterior", () => move(-1)),
        h("div", { class: "e-heading grow center" }, fmtMonth(first)),
        iconButton("chevron_right", "Mes siguiente", () => move(1))),
      h("div", { class: "p-cal" }, ...cells),
    ];
  }

  function calendarKeys(showFertile) {
    const key = (cls, name) => h("span", { class: "p-key" }, h("span", { class: `p-dot is-${cls}` }), name);
    return h("div", { class: "p-keys" },
      key("period", "Regla anotada"), key("predicted", "Regla estimada"),
      showFertile && key("fertile", "Fértil (estimado)"), showFertile && key("ovulation", "Ovulación (estimada)"));
  }

  function dayCard(perms, { editor = true } = {}) {
    const log = state.logs[toIso(selected)] ?? emptyLog(toIso(selected));
    const names = (keys, map) => (keys ?? []).map((k) => map[k]).filter(Boolean).join(", ");
    const lines = [];
    if (perms.symptoms) {
      if (log.flow > 0) lines.push(`Sangrado: ${Catalog.FLOW[log.flow] ?? ""}`);
      if (log.pain > 0) lines.push(`Dolor: ${Catalog.PAIN[log.pain] ?? ""}`);
      if (log.symptoms?.length) lines.push(`Síntomas: ${names(log.symptoms, Catalog.SYMPTOMS)}`);
    }
    if (perms.mood && log.moods?.length) lines.push(`Ánimo: ${names(log.moods, Catalog.MOODS)}`);
    return card(label(selected === today ? "Hoy" : fmtDate(selected)),
      ...(lines.length ? lines.map((l) => h("div", {}, l)) : [muted("Sin registros ese día.")]),
      editor && perms.log_day && selected <= today && dayEditor(shareId, toIso(selected), log, load));
  }

  function content() {
    const perms = view.perms;
    // A viewer known to be under 18 never sees relations nor fertile days.
    const age = ageOf(getState().profile);
    const viewerAdult = age === null || age >= 18;
    // A birth date only comes back for an adult owner; the server already withholds these for a minor.
    const adults = viewerAdult && !!view.state.profile.birth_date;
    const showIntimacy = perms.intimacy && adults;
    const showFertile = perms.fertile && adults;
    const a = perms.cycle ? analyze(state, today) : null;
    const out = [];

    const withSummary = part !== "calendar";
    const withCalendar = part !== "summary";
    if (part === "insights") return analysisBlocks(state, a, { fertile: showFertile });
    if (a && withSummary) out.push(...summary(a, showFertile));

    const canAdd = perms.log_intimacy && adults;
    const day = toIso(part === "summary" || selected > today ? today : selected);
    const addRelation = canAdd && ["Agregar relación", "plus",
      (cancel) => card(relationForm(shareId, { day, protection: "condom", emergency_pill: false }, load, cancel))];
    // Today's tab writes her day from here; the calendar keeps that button under the chosen day.
    const logDay = part === "summary" && perms.log_day && ["Anotar su día", "notebook_pen",
      (cancel) => card(dayForm(shareId, toIso(today), state.logs[toIso(today)] ?? emptyLog(toIso(today)), load, cancel))];
    if (part !== "calendar") {
      out.push(actions([message && ["Enviar mensaje", "message_circle", () => message()], logDay,
        part === "summary" && addRelation].filter(Boolean)));
    }
    // Without the cycle, Today still shows what she wrote today.
    if (part === "summary" && (perms.log_day || (!a && (perms.symptoms || perms.mood)))) out.push(dayCard(perms, { editor: false }));
    if (withCalendar && (perms.cycle || perms.symptoms || perms.mood || perms.log_day || showIntimacy)) {
      out.push(...calendar(a, showFertile));
      if (perms.cycle) out.push(calendarKeys(showFertile));
      if (perms.symptoms || perms.mood || perms.log_day) out.push(dayCard(perms));
    }
    if (part !== "summary" && addRelation) out.push(actions([addRelation]));

    const folds = [
      a && withSummary && tipsFold(a, showFertile),
      (showIntimacy || canAdd) && relationsList(shareId, state.intimacies, canAdd, load),
    ].filter(Boolean);
    if (folds.length) out.push(h("div", {}, folds));
    if (!perms.cycle && !perms.symptoms && !perms.mood && !showIntimacy && !perms.log_day && !perms.log_intimacy) {
      out.push(empty("eye_off", "Por ahora no comparte ninguna información."));
    }
    return out;
  }

  /** [focus] is the day or the button label to focus again after rebuilding. */
  function draw(focus) {
    const nodes = heading ? [...heading(view)] : [header(view?.ownerName || "Su ciclo", "#/compartir")];
    if (loading) nodes.push(h("div", { role: "status" }, muted("Cargando…")));
    if (!view) {
      if (error) {
        nodes.push(empty("cloud_off", error),
          secondaryButton("Reintentar", { icon: "refresh_cw", disabled: loading, onclick: load }));
      }
    } else {
      if (error) nodes.push(card(muted(`${error} Estás viendo lo último que se cargó.`)));
      nodes.push(...content(),
        secondaryButton("Actualizar", { icon: "refresh_cw", disabled: loading, onclick: load }),
        muted("Solo lectura. Ves únicamente lo que esta persona activó. Las fechas son estimaciones; no sirven como anticonceptivo ni como consejo médico."));
    }
    page.replaceChildren(...nodes.filter(Boolean));
    if (typeof focus === "number") page.querySelector(`[data-day="${focus}"]`)?.focus({ preventScroll: true });
    else if (focus) page.querySelector(`[aria-label="${focus}"]`)?.focus({ preventScroll: true });
  }

  async function load() {
    loading = true;
    draw();
    try {
      const result = await sharedView(shareId);
      state = complete(result.state);
      view = result;
      cache.set(shareId, result);
      error = null;
    } catch (e) {
      if (e.revoked) {
        cache.delete(shareId);
        view = null;
        state = null;
      }
      error = e.message || OFFLINE;
    }
    loading = false;
    draw();
  }

  load();
  return page;
}
