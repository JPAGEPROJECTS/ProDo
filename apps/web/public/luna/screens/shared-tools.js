// What someone who accompanies can write (with permission) and the analysis of the shared cycle.
import { partnerSaveIntimacy, partnerDeleteIntimacy, partnerSaveLog, Catalog } from "/luna/data.js";
import { toDay, todayDay, toIso, PHASES, CONFIDENCE } from "/luna/engine.js";
import {
  h, icon, label, muted, card, empty, primaryButton, secondaryButton, iconButton, choices, multiChoices,
  switchRow, field, confirmDialog, fmtDate, fmtDays,
} from "/luna/ui.js";

const byIndex = (list) => Object.fromEntries(list.map((text, i) => [String(i), text]));

export function dayEditor(shareId, day, log, done) {
  const box = h("div", { class: "stack" });
  const closed = () => box.replaceChildren(secondaryButton("Anotar su día", { icon: "notebook_pen", onclick: open }));
  function open() {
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
    box.replaceChildren(
      h("strong", {}, "Sangrado"),
      choices(byIndex(Catalog.FLOW), String(value.flow), (v) => { value.flow = Number(v); }),
      h("strong", {}, "Dolor"),
      choices(byIndex(Catalog.PAIN), String(value.pain), (v) => { value.pain = Number(v); }),
      h("strong", {}, "Ánimo"),
      multiChoices(Catalog.MOODS, [...value.moods], (moods) => { value.moods = [...moods]; }),
      save,
      secondaryButton("Cancelar", { icon: "x", onclick: closed }),
      note);
  }
  closed();
  return box;
}

export function relationsCard(shareId, intimacies, day, canAdd, done) {
  const box = card();
  const note = h("div", { "aria-live": "polite" });
  const recent = [...intimacies].sort((x, y) => y.day.localeCompare(x.day)).slice(0, 10);

  function list() {
    box.replaceChildren(...[
      label("Relaciones"),
      !recent.length && muted("No hay ninguna registrada."),
      ...recent.map((item) => h("div", { class: "row" },
        h("span", { class: "relation-icon" }, icon("heart", 20)),
        h("div", { class: "grow" },
          h("strong", {}, fmtDate(toDay(item.day))),
          muted((Catalog.PROTECTION[item.protection] ?? item.protection) +
            (item.emergency_pill ? ", pastilla de emergencia" : "") + (item.mine ? ". La anotaste tú" : ""))),
        canAdd && item.mine && iconButton("pencil", "Editar", () => form(item)),
        canAdd && item.mine && iconButton("trash_2", "Borrar", async () => {
          if (!(await confirmDialog("Borrar registro", "Se eliminará esta relación anotada.", "Borrar"))) return;
          const error = await partnerDeleteIntimacy(shareId, item.id);
          if (error) note.replaceChildren(muted(error));
          else done();
        }))),
      canAdd && secondaryButton("Agregar relación", { icon: "plus", onclick: () => form({ day, protection: "condom", emergency_pill: false }) }),
      note,
    ].filter(Boolean));
  }

  function form(start) {
    const item = { ...start };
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
    box.replaceChildren(
      label("Relación"),
      when,
      choices(Catalog.PROTECTION, item.protection, (v) => { item.protection = v; }),
      switchRow("Pastilla de emergencia", item.emergency_pill, (v) => { item.emergency_pill = v; }),
      save,
      secondaryButton("Cancelar", { icon: "x", onclick: list }),
      note);
  }

  list();
  return box;
}

export function analysisCards(state, a) {
  if (!a) return [card(empty("eye_off", "No comparte su ciclo, así que no hay análisis."))];
  if (!a.cycles.length) return [card(empty("chart_column", "Todavía no hay reglas anotadas."))];
  const closed = a.cycles.filter((c) => c.length !== null);
  const lengths = closed.map((c) => c.length);
  const average = lengths.length ? Math.round(lengths.reduce((s, n) => s + n, 0) / lengths.length) : a.cycleLength;
  const stat = (name, value) => card(label(name), h("div", { class: "e-stat" }, String(value)), muted("días"));
  const top = Math.max(1, ...lengths);
  return [
    h("div", { class: "e-stats" }, stat("Ciclo medio", average), stat("Regla media", a.periodLength)),
    lengths.length > 0 && h("div", { class: "e-stats" }, stat("Más corto", Math.min(...lengths)), stat("Más largo", top)),
    card(label("Regularidad"),
      h("div", { class: "e-heading" }, lengths.length < 3 ? "Aún faltan datos" : a.irregular ? "Ciclos irregulares" : "Ciclos bastante regulares"),
      muted(a.phase ? `Ahora: ${PHASES[a.phase].toLowerCase()}. Confianza de las fechas: ${CONFIDENCE[a.confidence].toLowerCase()}.` : "Sin estimación ahora.")),
    card(label("Historial de ciclos"), ...a.cycles.slice(-12).reverse().map((c) => h("div", {},
      h("div", { class: "e-strong" }, `Desde el ${fmtDate(c.start)}`),
      muted(`Regla de ${fmtDays(c.periodLength)}. ${c.length !== null ? `Ciclo de ${fmtDays(c.length)}.` : "Ciclo actual."}`)))),
    muted("Estos datos son una guía, no un diagnóstico."),
  ].filter(Boolean);
}
