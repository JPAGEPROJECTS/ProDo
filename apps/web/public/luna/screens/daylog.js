// Daily log of one date, plus relations for adults. Saves when leaving the screen.
import { analyze, dayKind, isMinor, toDay, toIso, todayDay } from "/luna/engine.js";
import { getState, getLog, saveLog, addIntimacy, removeIntimacy, getEnded, subscribe, Catalog } from "/luna/data.js";
import {
  h, icon, label, muted, card, empty, primaryButton, secondaryButton, iconButton,
  choices, multiChoices, switchRow, field, confirmDialog, fmtWeekday,
} from "/luna/ui.js";
import { fold } from "/luna/charts.js";
import { onSwipe } from "/luna/gestures.js";

// One icon per option, in the order of the catalog. Flow drops also grow with the level.
const FLOW_SIZE = [22, 12, 18, 23, 28];
const PAIN_ICON = ["smile", "meh", "frown", "zap"];
const MOOD_ICON = {
  happy: "smile", calm: "leaf", sensitive: "flower_2", sad: "frown",
  anxious: "waves", irritable: "triangle_alert", tired: "bed", energetic: "sun",
};

/** A grid of large toggle buttons. options: [{ code, text, art }]; isOn and onTap receive the code. */
function tiles(name, className, options, isOn, onTap) {
  const buttons = options.map(({ code, text, art }) => {
    const button = h("button", { type: "button", class: "log-tile", "data-code": code },
      h("span", { class: "log-art", "aria-hidden": "true" }, art), h("span", { class: "log-tile-text" }, text));
    button.addEventListener("click", () => { onTap(code); paint(); });
    return button;
  });
  const paint = () => buttons.forEach((b) => b.setAttribute("aria-pressed", String(isOn(b.dataset.code))));
  paint();
  return h("div", { class: `log-tiles ${className}`, role: "group", "aria-label": name }, buttons);
}

/** Three small bars, filled up to the level. */
const meter = (level) => h("span", { class: "log-meter" }, [1, 2, 3].map((n) => h("span", { class: n <= level ? "is-on" : "" })));

function flowTiles(selected, onSelect) {
  let value = selected;
  return tiles("Sangrado", "log-flow",
    Catalog.FLOW.map((text, i) => ({ code: String(i), text, art: icon("droplet", FLOW_SIZE[i]) })),
    (code) => Number(code) === value, (code) => { value = Number(code); onSelect(value); });
}

function painTiles(selected, onSelect) {
  let value = selected;
  return tiles("Dolor", "log-pain",
    Catalog.PAIN.map((text, i) => ({ code: String(i), text, art: [icon(PAIN_ICON[i], 26), meter(i)] })),
    (code) => Number(code) === value, (code) => { value = Number(code); onSelect(value); });
}

function moodTiles(selected, onChange) {
  const current = new Set(selected);
  return tiles("Ánimo", "log-mood",
    Object.entries(Catalog.MOODS).map(([code, text]) => ({ code, text, art: icon(MOOD_ICON[code] ?? "circle", 26) })),
    (code) => current.has(code), (code) => {
      if (!current.delete(code)) current.add(code);
      onChange([...current]);
    });
}

/** A secondary field: collapsed until it holds something. */
function extra(key, title, iconName, filled, ...content) {
  const box = fold(title, iconName, ...content);
  box.dataset.log = key;
  box.open = filled;
  return box;
}

/** A temperature typed with comma or point, or null outside 34 to 42 °C. */
function temperature(text) {
  const t = text.trim().replace(",", ".");
  const v = t === "" ? NaN : Number(t);
  return v >= 34 && v <= 42 ? v : null;
}

/** The form is redrawn when its data changes from outside, never over something being written. */
export function dayLog(ctx, isoDay) {
  const el = h("div", { class: "page log-page" });
  const snapshot = () => {
    const { profile, intimacies } = getState();
    return JSON.stringify([getLog(isoDay), profile, intimacies.filter((i) => i.day === isoDay), getEnded()]);
  };
  let shown;
  let form;
  const draw = () => {
    shown = snapshot();
    // A redraw with synced data must not close what she had opened.
    const opened = [...el.querySelectorAll("details[open]")].map((d) => d.dataset.log);
    form = dayForm(ctx, isoDay);
    el.replaceChildren(...form.nodes);
    for (const d of el.querySelectorAll("details")) if (opened.includes(d.dataset.log)) d.open = true;
  };
  const stop = subscribe(() => {
    if (!el.isConnected) stop();
    else if (!form.busy() && snapshot() !== shown) draw();
  });
  // The router also calls this when the tab is hidden, so it only saves.
  el.onLeave = () => form.save();
  draw();
  onSwipe(el, () => form.go(1), () => form.go(-1));
  return el;
}

function dayForm(ctx, isoDay) {
  const day = toDay(isoDay);
  const today = todayDay();
  const future = day > today;
  const state = getState();
  const minor = isMinor(state.profile);

  /** Null until she changes something, so newer synced data is never overwritten. */
  let draft = null;
  let addingRelation = false;
  const busy = () => draft !== null || addingRelation;
  const current = () => draft ?? getLog(isoDay);
  const edit = (patch) => { draft = { ...current(), ...patch }; };
  const save = () => {
    if (!draft) return;
    const value = draft;
    draft = null;
    if (JSON.stringify(value) !== JSON.stringify(getLog(isoDay))) saveLog(value);
  };
  // Replaces the history entry, so "back" leaves the log instead of walking the days.
  const open = (d) => {
    // Keeps the router's history.state, so its depth count stays right.
    history.replaceState(history.state, "", `#/dia/${toIso(d)}`);
    dispatchEvent(new HashChangeEvent("hashchange"));
  };

  const go = (step) => { if (!addingRelation) open(day + step); };

  const top = h("div", { class: "row day-top" },
    iconButton("arrow_left", "Volver", () => ctx.back()),
    h("h1", { class: "day-title grow" }, fmtWeekday(day)),
    iconButton("chevron_left", "Día anterior", () => open(day - 1)),
    iconButton("chevron_right", "Día siguiente", () => open(day + 1)));

  if (future) return { nodes: [top, ...futureDay(state, day, today, minor)], save, busy, go };

  const log = current();
  const section = (text, ...content) => h("section", { class: "stack" }, label(text), ...content);
  const pain = h("div", {});
  const painNote = (value) => pain.replaceChildren(
    ...(value === 3 ? [muted("Si el dolor te impide hacer tus cosas o no mejora con lo habitual, consulta a un profesional de salud.")] : []));
  painNote(log.pain);
  const pregnancy = h("div", {});
  const pregnancyNote = (value) => pregnancy.replaceChildren(
    ...(value === "positive" ? [muted("Un resultado positivo conviene confirmarlo cuanto antes con un profesional de salud.")] : []));
  pregnancyNote(log.pregnancy_test);

  const tempHint = h("p", {});
  const tempState = (text) => {
    const bad = text.trim() !== "" && temperature(text) === null;
    tempHint.className = bad ? "error" : "muted";
    tempHint.textContent = bad ? "Escribe una temperatura entre 34 y 42 °C. Así no se guardará." : "Tómala al despertar, antes de levantarte.";
  };
  const tempText = log.bbt == null ? "" : String(log.bbt).replace(".", ",");
  const temp = field("Ejemplo: 36,6", tempText, (text) => {
    const clean = text.replace(/[^\d.,]/g, "").slice(0, 5);
    if (clean !== text) temp.input.value = clean;
    tempState(clean);
    const value = temperature(clean);
    // A half-typed number keeps the last saved value.
    if (value !== null || clean.trim() === "") edit({ bbt: value });
  }, { inputmode: "decimal", autocomplete: "off" });
  tempState(tempText);

  const saveButton = h("div", { class: "day-save" }, primaryButton("Guardar", { icon: "check", onclick: () => { save(); ctx.back(); } }));

  const nodes = [
    top,
    section("Sangrado", flowTiles(log.flow, (flow) => edit({ flow }))),
    section("Dolor", painTiles(log.pain, (value) => { edit({ pain: value }); painNote(value); }), pain),
    section("Ánimo", moodTiles(log.moods, (moods) => edit({ moods }))),
    section("Síntomas", multiChoices(Catalog.SYMPTOMS, [...log.symptoms], (symptoms) => edit({ symptoms: [...symptoms] }))),
    state.profile.method === "pill" ? switchRow("Tomé la pastilla", log.pill_taken, (pill_taken) => edit({ pill_taken })) : null,
    h("div", { class: "log-extras" },
      extra("mucus", "Moco cervical", "droplets", Boolean(log.mucus),
        muted("Toca de nuevo para quitar."), choices(Catalog.MUCUS, log.mucus, (mucus) => edit({ mucus }), { toggle: true })),
      extra("temperature", "Temperatura basal (°C)", "thermometer", log.bbt != null, temp, tempHint),
      extra("tests", minor ? "Prueba de embarazo" : "Pruebas", "flask_conical",
        Boolean(log.pregnancy_test || (!minor && log.lh_test)),
        minor ? null : section("Prueba de ovulación (LH)", choices(Catalog.TEST, log.lh_test, (lh_test) => edit({ lh_test }), { toggle: true })),
        section(minor ? "Resultado" : "Prueba de embarazo",
          choices(Catalog.TEST, log.pregnancy_test, (value) => { edit({ pregnancy_test: value }); pregnancyNote(value); }, { toggle: true }),
          pregnancy)),
      extra("note", "Notas", "notebook_pen", Boolean(log.note),
        field("Solo tú las ves", log.note, (note) => edit({ note: note.slice(0, 1000) }), { multiline: true, maxlength: 1000 }))),
    // While a relation is being added its own button is the only "save", so it is not lost.
    minor ? null : relations(isoDay, (adding) => { addingRelation = adding; saveButton.hidden = adding; }),
    saveButton,
  ].filter(Boolean);
  return { nodes, save, busy, go };
}

function futureDay(state, day, today, minor) {
  const a = analyze(state, today, getEnded());
  const kind = dayKind(a, state, day);
  const [tone, iconName, text] = kind === "PREDICTED_PERIOD" || kind === "PERIOD" ? ["period", "droplet", "Se estima que puedes tener la regla."]
    : kind === "FERTILE" && !minor ? ["fertile", "sprout", "Cae dentro de la ventana fértil estimada."]
      : kind === "OVULATION" ? ["ovulation", "egg", "Se estima la ovulación."]
        : ["none", "calendar", "Sin nada especial estimado."];
  return [
    card(
      h("div", { class: "log-estimate" },
        h("span", { class: `log-badge is-${tone}` }, icon(iconName, 30)),
        h("div", { class: "grow" }, label("Estimación"), h("p", { class: "subhead" }, text))),
      muted(minor ? "Puede cambiar con lo que vayas anotando." : "Puede cambiar con lo que vayas anotando. Ningún día es seguro frente a un embarazo.")),
    empty("clock", "Podrás anotar este día cuando llegue."),
  ];
}

function relations(isoDay, onAdding) {
  const box = h("section", { class: "stack" });

  function render(adding) {
    onAdding(adding);
    const items = getState().intimacies.filter((i) => i.day === isoDay).map((item) =>
      card(h("div", { class: "row" },
        h("span", { class: "relation-icon" }, icon("heart", 20)),
        h("div", { class: "grow" },
          h("strong", {}, Catalog.PROTECTION[item.protection] ?? item.protection),
          item.emergency_pill ? muted("Con pastilla de emergencia") : null,
          item.added_by ? muted("Anotada por tu pareja") : null,
          item.note ? muted(item.note) : null),
        iconButton("trash_2", "Borrar este registro", async () => {
          if (!(await confirmDialog("Borrar registro", "Se eliminará esta relación anotada.", "Borrar"))) return;
          removeIntimacy(item.id);
          render(false);
        }))));
    box.replaceChildren(label("Relaciones"), ...items,
      adding ? form() : secondaryButton("Agregar relación", { icon: "plus", onclick: () => render(true) }));
  }

  function form() {
    const item = { day: isoDay, protection: "condom", emergency_pill: false, note: "" };
    const advice = h("div", {});
    return card(
      choices(Catalog.PROTECTION, item.protection, (protection) => {
        item.protection = protection;
        advice.replaceChildren(...(protection === "none"
          ? [muted("La pastilla de emergencia funciona mejor cuanto antes, hasta 3 a 5 días después según el tipo: pregunta en una farmacia o centro de salud. Una prueba de embarazo es fiable unas 3 semanas después, y también conviene revisar infecciones.")]
          : []));
      }),
      switchRow("Tomé la pastilla de emergencia", false, (v) => { item.emergency_pill = v; }),
      field("Nota (opcional)", "", (v) => { item.note = v.slice(0, 500); }, { multiline: true, maxlength: 500 }),
      advice,
      primaryButton("Guardar relación", { icon: "check", onclick: () => { addIntimacy({ ...item, note: item.note.trim() }); render(false); } }),
      secondaryButton("Cancelar", { icon: "x", onclick: () => render(false) }));
  }

  render(false);
  return box;
}
