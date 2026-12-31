// Port of screens/Partner.kt: read-only view of what someone shares with me.
import { getState, emptyLog, sharedView, Catalog } from "/luna/data.js";
import { dial, legend } from "/luna/screens/today.js";
import { dayEditor, relationsCard, analysisCards } from "/luna/screens/shared-tools.js";
import { analyze, dayKind, todayDay, toIso, ageOf, adviceForPartner, PHASES, CONFIDENCE } from "/luna/engine.js";
import {
  h, icon, label, muted, card, header, empty, secondaryButton, iconButton, fmtDate, fmtMonth,
} from "/luna/ui.js";

const OFFLINE = "Sin conexión. Inténtalo de nuevo.";
/** Last view of each share, so changing tabs does not start from a blank screen. */
const cache = new Map();
const KIND_NAMES = {
  PERIOD: ", regla", PREDICTED_PERIOD: ", regla prevista", FERTILE: ", fértil estimado",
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

/** [part] is "summary" or "calendar" for the companion tabs; [heading] replaces the back header. */
export function partner(ctx, shareId, { part = "all", heading, footer } = {}) {
  const page = h("div", { class: "page" });
  const today = todayDay();
  const now = new Date(today * 86400000);
  let view = cache.get(shareId) ?? null;
  let state = view && complete(view.state);
  let error = null;
  let loading = false;
  let month = { y: now.getUTCFullYear(), m: now.getUTCMonth() };
  let selected = today;

  function summaryCards(a, showFertile) {
    const phase = a.phase;
    // Without permission for fertile days, ovulation is not revealed through the phase either.
    const hidden = phase === "OVULATION" && !showFertile;
    let main;
    if (!phase) {
      main = card(muted(a.cycleDay === null ? "Todavía no hay un periodo registrado." : "Por ahora no hay una estimación para mostrar."));
    } else {
      const next = a.nextPeriod;
      main = card(
        label("Hoy"),
        h("div", { class: "e-phase" }, hidden ? "Mitad del ciclo" : PHASES[phase]),
        a.cycleDay !== null && muted(`Día ${a.cycleDay} de un ciclo de unos ${a.cycleLength} días`),
        next && label("Próxima regla"),
        next && h("div", {}, a.late > 0 ? `Con ${a.late} ${a.late === 1 ? "día" : "días"} de retraso`
          : next.start === next.end ? `Hacia el ${fmtDate(next.start)}`
            : `Entre el ${fmtDate(next.start)} y el ${fmtDate(next.end)}`),
        next && muted(`Confianza de la estimación: ${CONFIDENCE[a.confidence].toLowerCase()}`),
        showFertile && a.fertile && label("Días fértiles estimados"),
        showFertile && a.fertile && h("div", {}, `Del ${fmtDate(a.fertile.start)} al ${fmtDate(a.fertile.end)}`),
        showFertile && a.fertile && muted("Es una estimación. No sirve para evitar un embarazo."));
    }
    const tips = phase ? adviceForPartner(hidden ? "FOLLICULAR" : phase) : [];
    const ring = a.cycleDay !== null && [
      dial(state, a, today, a.cycleDay, !showFertile, { hide: !showFertile, whose: "su" }),
      legend(!showFertile, showFertile ? a : { ...a, ovulation: null }),
    ];
    return [...(ring || []), main, tips.length > 0 && card(label("Cómo acompañar"),
      ...tips.map((tip) => h("div", { class: "e-tip" }, icon("heart_handshake", 20), h("span", {}, tip))))];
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
    const cells = [];
    for (const d of ["L", "M", "M", "J", "V", "S", "D"]) cells.push(h("span", { class: "e-dow", "aria-hidden": "true" }, d));
    for (let i = 0; i < blanks; i++) cells.push(h("span"));
    for (let i = 0; i < length; i++) {
      const day = first + i;
      let kind = a ? dayKind(a, state, day) : "NONE";
      if (!showFertile && (kind === "FERTILE" || kind === "OVULATION")) kind = "NONE";
      cells.push(h("button", {
        type: "button",
        class: ["e-day", `e-${kind.toLowerCase()}`, day === today && "e-today", day === selected && "e-selected"]
          .filter(Boolean).join(" "),
        "aria-label": fmtDate(day) + KIND_NAMES[kind],
        "aria-pressed": String(day === selected),
        "data-day": String(day),
        onclick: () => {
          selected = day;
          draw(day);
        },
      }, String(i + 1)));
    }
    return [
      h("div", { class: "e-month" },
        iconButton("chevron_left", "Mes anterior", () => move(-1)),
        h("div", { class: "e-heading grow center" }, fmtMonth(first)),
        iconButton("chevron_right", "Mes siguiente", () => move(1))),
      h("div", { class: "e-cal" }, ...cells),
    ];
  }

  function dayCard(perms) {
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
      perms.log_day && selected <= today && dayEditor(shareId, toIso(selected), log, load));
  }

  function content() {
    const perms = view.perms;
    // A viewer known to be under 18 never sees relations nor fertile days.
    const age = ageOf(getState().profile);
    const viewerAdult = age === null || age >= 18;
    const showIntimacy = perms.intimacy && viewerAdult;
    const showFertile = perms.fertile && viewerAdult;
    const a = perms.cycle ? analyze(state, today) : null;
    const out = [];

    const withSummary = part !== "calendar";
    const withCalendar = part !== "summary";
    if (part === "insights") return analysisCards(state, perms.cycle ? analyze(state, today) : null);
    if (a && withSummary) out.push(...summaryCards(a, showFertile));
    // Without the cycle, Today still shows what she wrote today.
    if (part === "summary" && (perms.log_day || (!a && (perms.symptoms || perms.mood)))) out.push(dayCard(perms));
    if (withCalendar && (perms.cycle || perms.symptoms || perms.mood || perms.log_day || showIntimacy)) {
      out.push(...calendar(a, showFertile));
      if (perms.cycle) {
        out.push(muted("Relleno: regla registrada. Borde rojo: regla prevista." +
          (showFertile ? " Borde verde: fértil. Borde ámbar: ovulación." : "")));
      }
      if (perms.symptoms || perms.mood || perms.log_day) out.push(dayCard(perms));
    }
    const canAdd = perms.log_intimacy && viewerAdult;
    if (showIntimacy || canAdd) {
      const day = toIso(part === "summary" || selected > today ? today : selected);
      out.push(relationsCard(shareId, state.intimacies, day, canAdd, load));
    }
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
      nodes.push(...content(), ...(footer ? footer() : []),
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
