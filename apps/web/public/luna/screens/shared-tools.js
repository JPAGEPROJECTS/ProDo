// What someone who accompanies can write (with permission), and the strip of the shared cycle.
import { partnerSaveIntimacy, partnerDeleteIntimacy, partnerSaveLog, Catalog } from "/luna/data.js";
import { toDay, todayDay, toIso, dayKind } from "/luna/engine.js";
import { phaseStrip, fold } from "/luna/charts.js";
import {
  h, icon, label, muted, primaryButton, secondaryButton, iconButton, choices, multiChoices,
  switchRow, field, confirmDialog, fmtDate,
} from "/luna/ui.js";

const byIndex = (list) => Object.fromEntries(list.map((text, i) => [String(i), text]));

/** Button that opens the day form only when tapped. */
export function dayEditor(shareId, day, log, done) {
  const box = h("div", { class: "stack" });
  const closed = () => box.replaceChildren(secondaryButton("Anotar su día", { icon: "notebook_pen", onclick: open }));
  const open = () => box.replaceChildren(dayForm(shareId, day, log, done, closed));
  closed();
  return box;
}

export function dayForm(shareId, day, log, done, cancel) {
  const value = { flow: log.flow ?? 0, pain: log.pain ?? 0, moods: [...(log.moods ?? [])] };
  const note = h("div", { "aria-live": "polite" });
  const save = primaryButton("Guardar", {
    icon: "check",
    onclick: async () => {
      save.disabled = true;
      const error = await partnerSaveLog(shareId, day, value);
      save.disabled = false;
      if (error) note.replaceChildren(muted(error));
      else done();
    },
  });
  return h("div", { class: "stack" },
    h("strong", {}, "Sangrado"),
    choices(byIndex(Catalog.FLOW), String(value.flow), (v) => { value.flow = Number(v); }),
    h("strong", {}, "Dolor"),
    choices(byIndex(Catalog.PAIN), String(value.pain), (v) => { value.pain = Number(v); }),
    h("strong", {}, "Ánimo"),
    multiChoices(Catalog.MOODS, [...value.moods], (moods) => { value.moods = [...moods]; }),
    save,
    secondaryButton("Cancelar", { icon: "x", onclick: cancel }),
    note);
}

export function relationForm(shareId, start, done, cancel) {
  const item = { ...start };
  const note = h("div", { "aria-live": "polite" });
  const when = field("Fecha", item.day, (v) => { item.day = v; }, { type: "date" });
  when.input.max = toIso(todayDay());
  const save = primaryButton("Guardar relación", {
    icon: "check",
    onclick: async () => {
      if (!item.day || item.day > toIso(todayDay())) return note.replaceChildren(muted("Elige una fecha válida."));
      save.disabled = true;
      const error = await partnerSaveIntimacy(shareId, item);
      save.disabled = false;
      if (error) note.replaceChildren(muted(error));
      else done();
    },
  });
  return h("div", { class: "stack" },
    label("Relación"),
    when,
    choices(Catalog.PROTECTION, item.protection, (v) => { item.protection = v; }),
    switchRow("Pastilla de emergencia", item.emergency_pill, (v) => { item.emergency_pill = v; }),
    save,
    secondaryButton("Cancelar", { icon: "x", onclick: cancel }),
    note);
}

/** The recorded relations, collapsed. Editing one opens its form in place of the list. */
export function relationsList(shareId, intimacies, canAdd, done) {
  const box = h("div", { class: "stack" });
  const note = h("div", { "aria-live": "polite" });
  const recent = [...intimacies].sort((x, y) => y.day.localeCompare(x.day)).slice(0, 10);

  function list() {
    box.replaceChildren(...[
      !recent.length && muted("No hay ninguna registrada."),
      ...recent.map((item) => h("div", { class: "row" },
        h("span", { class: "relation-icon" }, icon("heart", 20)),
        h("div", { class: "grow" },
          h("strong", {}, fmtDate(toDay(item.day))),
          muted((Catalog.PROTECTION[item.protection] ?? item.protection) +
            (item.emergency_pill ? ", pastilla de emergencia" : "") + (item.mine ? ". La anotaste tú" : ""))),
        canAdd && item.mine && iconButton("pencil", "Editar", () => box.replaceChildren(relationForm(shareId, item, done, list))),
        canAdd && item.mine && iconButton("trash_2", "Borrar", async () => {
          if (!(await confirmDialog("Borrar registro", "Se eliminará esta relación anotada.", "Borrar"))) return;
          const error = await partnerDeleteIntimacy(shareId, item.id);
          if (error) note.replaceChildren(muted(error));
          else done();
        }))),
      note,
    ].filter(Boolean));
  }

  list();
  return fold(recent.length ? `Relaciones (${recent.length})` : "Relaciones", "heart", box);
}

const STRIP = {
  PERIOD: ["period", "Regla"], PREDICTED_PERIOD: ["predicted", "Regla estimada"],
  FERTILE: ["fertile", "Fértil"], OVULATION: ["ovulation", "Ovulación estimada"], NONE: ["rest", "Resto del ciclo"],
};

/** The current cycle as a strip with today marked; null without a recorded period. */
export function cycleStrip(state, a, showFertile) {
  if (a.cycleDay === null) return null;
  const today = todayDay();
  const total = Math.min(Math.max(a.cycleLength, a.cycleDay, 1), 90);
  const first = today - (a.cycleDay - 1);
  const parts = [];
  for (let i = 0; i < total; i++) {
    let kind = dayKind(a, state, first + i);
    if (!showFertile && (kind === "FERTILE" || kind === "OVULATION")) kind = "NONE";
    const [cls, name] = STRIP[kind];
    if (parts.at(-1)?.kind === cls) parts.at(-1).days++;
    else parts.push({ kind: cls, name, days: 1 });
  }
  const seen = [...new Map(parts.filter((p) => p.kind !== "rest").map((p) => [p.kind, p.name]))];
  return h("div", { class: "stack" },
    phaseStrip(parts, { marker: Math.min(a.cycleDay, total) - 1, label: `Día ${a.cycleDay} de un ciclo de unos ${a.cycleLength} días` }),
    h("div", { class: "p-keys" }, seen.map(([cls, name]) => h("span", { class: "p-key" }, h("span", { class: `p-dot is-${cls}` }), name))));
}
