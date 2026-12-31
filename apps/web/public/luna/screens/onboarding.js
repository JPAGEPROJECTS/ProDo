// First-run steps. Mirrors Onboarding.kt. The account already exists here: the web requires one.
import { ageOf, todayDay, toDay, toIso } from "/luna/engine.js";
import { Catalog, getState, getLog, saveLog, saveProfile, signOut } from "/luna/data.js";
import {
  h, icon, title, label, muted, card, primaryButton, secondaryButton, iconButton, switchRow, field,
  confirmDialog, fmtDate, fmtMonth,
} from "/luna/ui.js";
import { fold } from "/luna/charts.js";

export function onboarding(ctx) {
  const saved = getState().profile;
  const today = todayDay();
  const root = h("div", { class: "page" });
  const [by = "", bm = "", bd = ""] = saved.birth_date ? saved.birth_date.split("-") : [];

  let step = "WELCOME";
  let companion = saved.companion ?? false;
  let name = saved.name ?? "";
  let d = bd && String(Number(bd));
  let m = bm && String(Number(bm));
  let y = by;
  let goal = saved.goal ?? "track";
  let method = saved.method ?? "none";
  let lastStart = null;
  let unknownStart = false;
  let cycle = saved.cycle_length ?? 28;
  let period = saved.period_length ?? 5;
  let monthOffset = 0;

  /** ISO birth date, or null while what was typed is not a real date. */
  const birth = () => {
    if (saved.birth_date) return saved.birth_date;
    if (y.length !== 4 || !d || !m) return null;
    const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    const real = date.getUTCDate() === Number(d) && date.getUTCMonth() === Number(m) - 1;
    return real ? date.toISOString().slice(0, 10) : null;
  };
  const age = () => (birth() ? ageOf({ birth_date: birth() }, today) : null);
  const birthOk = () => age() !== null && age() >= 8 && age() <= 100;
  const minor = () => (age() ?? 0) < 18;

  const steps = () =>
    companion ? ["WELCOME", "NAME", "BIRTH"]
      : minor() ? ["WELCOME", "NAME", "BIRTH", "METHOD", "PERIOD"]
        : ["WELCOME", "NAME", "BIRTH", "GOAL", "METHOD", "PERIOD"];
  const index = () => Math.max(steps().indexOf(step), 0);

  function finish() {
    const isMinor = minor();
    saveProfile({
      name: name.trim(),
      birth_date: birth(),
      goal: isMinor || companion ? "track" : goal,
      method: companion || (isMinor && method === "condom") ? "none" : method,
      cycle_length: cycle,
      period_length: period,
      onboarded: true,
      companion,
    });
    const start = companion || unknownStart ? null : lastStart;
    if (start !== null) {
      for (let i = 0; i < period && start + i <= today; i++) {
        const log = getLog(toIso(start + i));
        if (log.flow < 2) saveLog({ ...log, flow: 3 });
      }
    }
    ctx.go("#/hoy");
  }

  function show(next) {
    step = next;
    render();
    root.scrollTop = 0;
  }
  const forward = () => (index() === steps().length - 1 ? finish() : show(steps()[index() + 1]));

  const fact = (name, text) => h("div", { class: "d-fact" }, icon(name, 20), h("p", {}, text));
  const badge = (name) => h("div", { class: "in-badge" }, icon(name, 24));

  /** Single choice drawn as rows (or a two column grid). */
  function options(map, selected, onSelect, { icons, grid } = {}) {
    const buttons = Object.entries(map).map(([code, text]) => h("button", {
      type: "button", class: "in-option", "aria-pressed": String(code === selected),
      onclick: (event) => {
        buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === event.currentTarget)));
        onSelect(code);
      },
    }, icons && h("span", { class: "in-ico" }, icon(icons[code], 20)), h("span", { class: "grow" }, text),
      h("span", { class: "in-check" }, icon("check", 20))));
    return h("div", { class: grid ? "in-options in-options-grid" : "in-options", role: "group" }, buttons);
  }

  function welcome() {
    return [
      h("div", { class: "d-moon" }, icon("moon", 48)),
      title("Luna"),
      h("p", { class: "d-lead" }, "Un diario de tu ciclo: en qué etapa estás, cuándo puede llegar tu regla y cómo te sientes."),
      h("ul", { class: "in-features" }, [["calendar_days", "Tu etapa"], ["droplet", "Tu regla"], ["smile", "Cómo te sientes"]]
        .map(([name, text]) => h("li", {}, badge(name), h("span", {}, text)))),
      card(
        fact("lock", "Lo que anotas es tuyo. Tú decides si lo compartes, con quién y qué puede ver."),
        fact("info", "Luna hace estimaciones. No es un anticonceptivo ni reemplaza una consulta médica."),
      ),
      primaryButton("Empezar", { onclick: () => { companion = false; show("NAME"); } }),
      secondaryButton("Me invitaron a ver un ciclo", { icon: "users", onclick: () => { companion = true; show("NAME"); } }),
      secondaryButton("Entrar con otra cuenta", {
        icon: "log_out",
        onclick: async () => {
          await signOut();
          ctx.go("#/cuenta");
          ctx.rerender();
        },
      }),
    ];
  }

  function nameStep() {
    const next = primaryButton("Continuar", { disabled: !name.trim(), onclick: forward });
    return [
      badge("user"),
      title("¿Cómo te llamas?"),
      muted("Así te saludamos. Puede ser un apodo."),
      field("Nombre", name, (v) => { name = v; next.disabled = !v.trim(); }, {
        maxlength: 40, autocomplete: "nickname", onEnter: () => name.trim() && forward(),
      }),
      next,
    ];
  }

  function birthStep() {
    const next = primaryButton(companion ? "Terminar" : "Continuar", {
      disabled: !birthOk(),
      onclick: async () => {
        if (!saved.birth_date) {
          const ok = await confirmDialog("Confirma la fecha",
            `Naciste el ${fmtDate(toDay(birth()))} de ${birth().slice(0, 4)}. Después no se podrá cambiar.`, "Está bien");
          if (!ok) return;
        }
        forward();
      },
    });
    const answer = h("p", { "aria-live": "polite" });
    const check = () => {
      const ok = birthOk();
      answer.className = ok ? "d-strong" : "error";
      answer.textContent = ok
        ? `${fmtDate(toDay(birth()))} de ${birth().slice(0, 4)}. Tienes ${age()} años.`
        : y.length === 4 && d && m ? "Revisa la fecha: no parece válida." : "";
      next.disabled = !ok;
    };
    const part = (text, value, max, set) => {
      const wrap = field(text, value, (v) => {
        const clean = v.replace(/\D/g, "").slice(0, max);
        if (clean !== v) wrap.input.value = clean;
        set(clean);
        check();
      }, { inputmode: "numeric", maxlength: max, autocomplete: "off" });
      return wrap;
    };
    check();
    return [
      badge("calendar"),
      title("¿Cuándo naciste?"),
      saved.birth_date
        ? muted("Tu fecha de nacimiento ya está guardada y no se puede cambiar.")
        : muted("Escribe el día, el mes y el año. Por ejemplo: 7, 3, 2008."),
      !saved.birth_date && h("div", { class: "d-date" },
        part("Día", d, 2, (v) => { d = v; }),
        part("Mes", m, 2, (v) => { m = v; }),
        part("Año", y, 4, (v) => { y = v; })),
      answer,
      card(fact("shield_check", "No podrás cambiarla después. De tu edad depende qué funciones se activan y cómo se protege tu privacidad, así que anótala bien.")),
      next,
    ];
  }

  function goalStep() {
    const warning = card(fact("triangle_alert", "Las fechas fértiles son aproximadas y ningún día es seguro. Luna no sustituye un método anticonceptivo; el condón además protege de infecciones."));
    warning.hidden = goal !== "avoid";
    return [
      badge("milestone"),
      title("¿Para qué quieres usar Luna?"),
      options(Catalog.GOALS, goal, (code) => { goal = code; warning.hidden = code !== "avoid"; },
        { icons: { track: "calendar_days", avoid: "shield" } }),
      warning,
      primaryButton("Continuar", { onclick: forward }),
    ];
  }

  function methodStep() {
    const methods = { ...Catalog.METHODS };
    if (minor()) delete methods.condom;
    return [
      badge("pill"),
      title(minor() ? "¿Usas algún tratamiento hormonal o DIU?" : "¿Qué método anticonceptivo usas?"),
      options(methods, method, (code) => { method = code; }, { grid: true }),
      fold("Por qué lo preguntamos", "info",
        muted("Algunos métodos hormonales frenan la ovulación y cambian el sangrado; así las estimaciones se ajustan.")),
      primaryButton("Continuar", { onclick: forward }),
    ];
  }

  function datePicker(onPick) {
    const now = new Date(today * 86400000);
    const first = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + monthOffset, 1) / 86400000;
    const shown = new Date(first * 86400000);
    const length = new Date(Date.UTC(shown.getUTCFullYear(), shown.getUTCMonth() + 1, 0)).getUTCDate();
    const lead = (shown.getUTCDay() + 6) % 7;
    const cells = [...["L", "M", "M", "J", "V", "S", "D"].map((w) => h("span", { class: "d-weekday", "aria-hidden": "true" }, w))];
    for (let i = 0; i < lead; i++) cells.push(h("span"));
    for (let n = 1; n <= length; n++) {
      const day = first + n - 1;
      cells.push(h("button", {
        type: "button",
        class: "d-day",
        "aria-label": fmtDate(day),
        "aria-pressed": String(day === lastStart),
        disabled: day > today,
        onclick: () => onPick(day),
      }, String(n)));
    }
    const move = (by) => {
      monthOffset = Math.min(Math.max(monthOffset + by, -6), 0);
      render();
    };
    return h("div", { class: "stack" },
      h("div", { class: "d-month" },
        iconButton("chevron_left", "Mes anterior", () => move(-1)),
        h("strong", {}, fmtMonth(first)),
        monthOffset < 0 ? iconButton("chevron_right", "Mes siguiente", () => move(1)) : h("span", { class: "d-spacer" })),
      h("div", { class: "d-grid" }, cells),
      lastStart !== null && h("p", { class: "d-strong" }, `Elegiste el ${fmtDate(lastStart)}.`));
  }

  function stepper(value, min, max, unit, set) {
    const text = h("span", { class: "d-value", "aria-live": "polite" });
    const less = h("button", { type: "button", class: "btn d-sign", "aria-label": `Menos ${unit}` }, "-");
    const more = h("button", { type: "button", class: "btn d-sign", "aria-label": `Más ${unit}` }, "+");
    const update = (next) => {
      value = next;
      set(next);
      text.textContent = `${next} ${unit}`;
      less.disabled = next <= min;
      more.disabled = next >= max;
    };
    less.onclick = () => update(value - 1);
    more.onclick = () => update(value + 1);
    update(value);
    return h("div", { class: "d-stepper" }, text, less, more);
  }

  function periodStep() {
    const done = primaryButton("Terminar", { disabled: !unknownStart && lastStart === null, onclick: finish });
    const heading = (name, text) => h("div", { class: "in-section" }, icon(name, 16), label(text));
    return [
      badge("droplet"),
      title("Tu última regla"),
      muted("¿Qué día empezó la más reciente?"),
      !unknownStart && datePicker((day) => { lastStart = day; render(); }),
      switchRow("No lo recuerdo o aún no me ha llegado", unknownStart, (on) => { unknownStart = on; render(); }),
      card(
        heading("droplet", "Cuánto suele durar la regla"),
        stepper(period, 2, 10, "días de regla", (v) => { period = v; })),
      card(
        heading("refresh_cw", "Cada cuánto llega"),
        stepper(cycle, 15, 60, "días de ciclo", (v) => { cycle = v; }),
        fold("Cómo se cuenta", "info",
          muted("Del primer día de una regla al primer día de la siguiente. Si no lo sabes, deja 28; se ajustará con lo que anotes."))),
      done,
    ];
  }

  function render() {
    const total = steps().length - 1;
    const top = step !== "WELCOME" && h("div", { class: "d-top" },
      iconButton("arrow_left", "Volver", () => show(steps()[index() - 1])),
      h("div", { class: "d-progress", role: "img", "aria-label": `Paso ${index()} de ${total}` },
        Array.from({ length: total }, (_, i) => h("span", { class: i < index() ? "on" : "" }))));
    const body = { WELCOME: welcome, NAME: nameStep, BIRTH: birthStep, GOAL: goalStep, METHOD: methodStep, PERIOD: periodStep }[step]();
    root.replaceChildren(...[top, ...body].filter(Boolean));
  }

  render();
  return root;
}
