// Profile, account, appearance, data and about. Mirrors Settings.kt without the lock.
import { isMinor, toDay, todayDay, toIso } from "/luna/engine.js";
import {
  Catalog, getState, subscribe, getPref, setPref, isSignedIn, saveProfile, signOut, wipeRemote, exportJson, exportCsv,
} from "/luna/data.js";
import {
  h, title, label, muted, card, primaryButton, secondaryButton, choices, field, confirmDialog, applyAppearance,
  switchRow,
  fmtDate, icon, nightPrefs,
} from "/luna/ui.js";
import { fold } from "/luna/charts.js";
import * as push from "/luna/push.js";

const ACCENTS = { "#B4543A": "Terracota", "#8A3B5C": "Ciruela", "#2F6B52": "Botella", "#946312": "Ámbar", "#2F6178": "Tinta" };

/** Section heading: small icon and label. */
const section = (iconName, text) => h("div", { class: "in-section" }, icon(iconName, 16), label(text));
/** A row that opens another screen. */
const navRow = (iconName, text, onclick) => h("button", { type: "button", class: "in-nav", onclick },
  h("span", { class: "in-ico" }, icon(iconName, 20)), h("span", { class: "grow" }, text), icon("chevron_right", 20));
const fact = (iconName, text) => h("div", { class: "in-fact" }, icon(iconName, 20), h("p", {}, text));
const withIcon = (iconName, row) => {
  row.prepend(h("span", { class: "in-ico" }, icon(iconName, 20)));
  return row;
};

export function settings(ctx) {
  const minor = isMinor(getState().profile);
  const companion = getState().profile.companion;
  const links = card(
    navRow("user", "Mi cuenta", () => ctx.go("#/cuenta")),
    navRow("users", companion ? "Códigos y accesos" : minor ? "Compartir con una persona de confianza" : "Compartir con mi pareja",
      () => ctx.go("#/compartir")),
    withIcon("heart_handshake", switchRow("Solo acompañar", companion, (on) => {
      saveProfile({ companion: on });
      ctx.rerender();
    }, { subtitle: "Ves lo que comparten contigo, sin registro de ciclo propio" })));
  links.classList.add("in-group");
  return h("div", { class: "page" },
    title("Ajustes"),
    section("user", "Mi perfil"),
    profileCard(),
    section("users", minor ? "Cuenta y compartir" : "Cuenta y pareja"),
    links,
    section("bell", "Recordatorios"),
    reminderCard(),
    section("palette", "Apariencia"),
    appearanceCard(),
    section("shield", "Mis datos"),
    dataCard(ctx),
    section("info", "Acerca de Luna"),
    aboutCard(minor));
}

function profileCard() {
  /** Only what she changed here: saving must not write back values that a sync has replaced. */
  let edits = {};
  const status = h("p", { class: "d-message", role: "status" });
  const box = card();
  let drawn = "";
  /** Which folded groups she left open, so a redraw keeps them. */
  const open = {};
  const group = (key, summary, iconName, ...content) => {
    const el = fold(summary, iconName, ...content);
    el.open = !!open[key];
    el.addEventListener("toggle", () => { open[key] = el.open; });
    return el;
  };
  const value = (key) => edits[key] ?? getState().profile[key];
  const edit = (key, v) => {
    edits[key] = v;
    status.textContent = "";
  };

  function text(name, key, maxlength) {
    return field(name, value(key) ?? "", (v) => edit(key, v), { maxlength, autocomplete: "nickname" });
  }

  function number(name, key) {
    const wrap = field(name, String(value(key)), (v) => {
      const digits = v.replace(/\D/g, "").slice(0, 2);
      if (digits !== v) wrap.input.value = digits;
      edit(key, digits);
    }, { inputmode: "numeric", maxlength: 2 });
    return wrap;
  }

  function birthRow() {
    const birth = getState().profile.birth_date;
    if (birth) return fact("lock", `Fecha de nacimiento: ${fmtDate(toDay(birth))} de ${birth.slice(0, 4)}. No se puede cambiar.`);
    let chosen = "";
    const year = new Date().getFullYear();
    const wrap = field("Fecha de nacimiento", "", (v) => { chosen = v; }, { type: "date" });
    wrap.input.min = `${year - 80}-01-01`;
    wrap.input.max = `${year - 8}-12-31`;
    return h("div", { class: "stack" }, wrap, secondaryButton("Guardar fecha de nacimiento", {
      icon: "calendar",
      onclick: async () => {
        if (!chosen || chosen < wrap.input.min || chosen > wrap.input.max) {
          status.textContent = "Elige una fecha válida.";
          return;
        }
        const ok = await confirmDialog("Confirma la fecha",
          `Naciste el ${fmtDate(toDay(chosen))} de ${chosen.slice(0, 4)}. Después no se podrá cambiar.`, "Guardar");
        if (!ok) return;
        const becomesMinor = isMinor({ birth_date: chosen });
        saveProfile(becomesMinor ? { birth_date: chosen, goal: "track" } : { birth_date: chosen });
        draw();
      },
    }));
  }

  function save() {
    const minor = isMinor(getState().profile);
    const patch = {};
    const limits = [
      ["cycle_length", 15, 60, "El ciclo debe estar entre 15 y 60 días."],
      ["period_length", 1, 14, "La regla debe durar entre 1 y 14 días."],
      ["luteal_length", 9, 18, "La fase lútea debe estar entre 9 y 18 días."],
    ];
    for (const [key, min, max, message] of limits) {
      if (edits[key] === undefined) continue;
      const n = Number(edits[key]);
      if (!(n >= min && n <= max)) {
        status.textContent = message;
        return;
      }
      patch[key] = n;
    }
    if (edits.name !== undefined) patch.name = edits.name.trim();
    if (edits.method !== undefined) patch.method = edits.method;
    if (minor) patch.goal = "track";
    else if (edits.goal !== undefined) patch.goal = edits.goal;
    edits = {};
    saveProfile(patch);
    draw();
    status.textContent = "Perfil guardado.";
  }

  function draw() {
    const profile = getState().profile;
    const minor = isMinor(profile);
    drawn = JSON.stringify(profile);
    const methods = { ...Catalog.METHODS };
    if (minor) delete methods.condom;
    box.replaceChildren(...[
      text("Nombre", "name", 40),
      birthRow(),
      // Someone who only accompanies has no cycle settings.
      ...(profile.companion ? [] : [
      !minor && h("p", {}, "Mi objetivo"),
      !minor && choices(Catalog.GOALS, value("goal"), (code) => edit("goal", code)),
      group("cycle", "Duraciones del ciclo", "calendar_days",
        number("Duración del ciclo (días)", "cycle_length"),
        number("Duración de la regla (días)", "period_length"),
        number("Fase lútea (días)", "luteal_length"),
        muted("La fase lútea va de la ovulación a la regla; si no la conoces, deja 14. Con varios ciclos registrados, Luna usa tus datos.")),
      group("method", minor ? "Tratamiento hormonal o DIU" : "Método anticonceptivo", "pill",
        choices(methods, value("method"), (code) => edit("method", code))),
      ]),
      primaryButton("Guardar perfil", { icon: "check", onclick: save }),
      status,
    ].filter(Boolean));
  }

  draw();
  // A sync that finishes while the screen is open refreshes the untouched fields.
  let shown = false;
  const stop = subscribe(() => {
    shown ||= box.isConnected;
    if (!box.isConnected) {
      if (shown) stop();
    } else if (JSON.stringify(getState().profile) !== drawn) draw();
  });
  return box;
}

function reminderCard() {
  const box = card();
  const status = h("p", { class: "d-message", role: "status" });
  const say = (text) => { status.textContent = text ?? ""; };
  const minor = isMinor(getState().profile);
  const keep = (patch) => push.save(patch).then(() => say(""), () => say("No se pudo guardar. Se reintentará con conexión."));

  async function draw() {
    if (push.needsInstall()) {
      box.replaceChildren(muted("En iPhone los avisos solo funcionan con Luna instalada: en Safari toca Compartir y Añadir a pantalla de inicio, y abre Luna desde ese icono."));
      return;
    }
    if (!push.supported()) {
      box.replaceChildren(muted("Este navegador no admite notificaciones. En iPhone hace falta iOS 16.4 o posterior."));
      return;
    }
    if (!(await push.isOn().catch(() => false))) {
      const start = primaryButton("Activar avisos", {
        icon: "bell",
        onclick: async () => {
          start.disabled = true;
          const error = await push.enable();
          start.disabled = false;
          say(error);
          if (!error) draw();
        },
      });
      box.replaceChildren(muted(getState().profile.companion ? "Recibe un aviso cuando se acerque su regla o te envíe un mensaje." : "Recibe un aviso cuando se acerque tu regla o para anotar tu día."), start, status);
      return;
    }
    const options = push.settings();
    const time = (text, key) => {
      const input = field(text, options[key], (value) => { if (value) keep({ [key]: value }); }, { type: "time" });
      return input;
    };
    const companion = getState().profile.companion;
    const rows = companion ? [
      withIcon("droplet", switchRow("Su regla se acerca", options.period, (period) => keep({ period }), { subtitle: "Si comparte su ciclo contigo" })),
      !minor && withIcon("sprout", switchRow("Sus días fértiles", options.fertile, (fertile) => keep({ fertile }), { subtitle: "Solo si te los comparte" })),
      time("Hora de los avisos", "at"),
      withIcon("eye_off", switchRow("Modo discreto", options.discreet, (discreet) => keep({ discreet }), { subtitle: "Los avisos no mencionan su ciclo" })),
      muted("Los mensajes que te envíe también llegan como aviso."),
      secondaryButton("Desactivar avisos", { icon: "x", onclick: async () => { await push.disable(); draw(); } }),
      status,
    ] : [
      withIcon("droplet", switchRow("Regla próxima", options.period, (period) => keep({ period }))),
      !minor && withIcon("sprout", switchRow("Días fértiles", options.fertile, (fertile) => keep({ fertile }), { subtitle: "Estimados, no sirven como anticonceptivo" })),
      withIcon("notebook_pen", switchRow("Registrar mi día", options.log, (log) => keep({ log }))),
      time("Hora de los avisos", "at"),
      withIcon("pill", switchRow("Pastilla", options.pill, (pill) => keep({ pill }).then(draw))),
      options.pill && time("Hora de la pastilla", "pillAt"),
      withIcon("eye_off", switchRow("Modo discreto", options.discreet, (discreet) => keep({ discreet }), {
        subtitle: minor ? "Los avisos no mencionan la regla" : "Los avisos no mencionan la regla ni los días fértiles",
      })),
      muted("Las fechas se actualizan cada vez que abres Luna."),
      secondaryButton("Desactivar avisos", { icon: "x", onclick: async () => { await push.disable(); draw(); } }),
      status,
    ];
    box.replaceChildren(...rows.filter(Boolean));
  }

  draw();
  return box;
}

function appearanceCard() {
  const set = (key, value) => {
    setPref(key, value);
    applyAppearance();
  };
  /** Single choice drawn as tiles. */
  const tiles = (name, options, selected, key, face) => {
    const buttons = options.map(([code, text]) => h("button", {
      type: "button", class: "in-tile", "aria-pressed": String(code === selected),
      onclick: (event) => {
        set(key, code);
        buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === event.currentTarget)));
      },
    }, face(code), h("span", {}, text)));
    return h("div", { class: `in-picks in-picks-${options.length}`, role: "group", "aria-label": name }, buttons);
  };
  const themeIcons = { system: "smartphone", light: "sun", dark: "moon" };
  return card(
    h("p", {}, "Tema"),
    tiles("Tema", [["system", "Del sistema"], ["light", "Claro"], ["dark", "Oscuro"]], getPref("theme") || "system", "theme",
      (code) => icon(themeIcons[code], 20)),
    h("p", {}, "Color"),
    tiles("Color", Object.entries(ACCENTS), getPref("accent") || "#B4543A", "accent",
      (code) => h("span", { class: "in-swatch", style: `background:${code}`, "aria-hidden": "true" })),
    nightSettings(set));
}

/** "Oscuro de noche": the switch and, when on, its two times. */
function nightSettings(set) {
  const box = h("div", { class: "stack" });
  const draw = () => {
    const { on, from, to } = nightPrefs();
    const help = () => {
      const now = nightPrefs();
      return now.from === now.to
        ? "Las dos horas son iguales: no se activa."
        : `De ${globalThis.LunaNight.label(now.from)} a ${globalThis.LunaNight.label(now.to)} la app se ve oscura.`;
    };
    const row = withIcon("moon", switchRow("Oscuro de noche", on, (value) => {
      set("night", value);
      draw();
    }, { subtitle: help() }));
    const time = (text, key, value) => field(text, value, (chosen) => {
      if (!chosen) return;
      set(key, chosen);
      row.querySelector(".muted").textContent = help();
    }, { type: "time" });
    box.replaceChildren(...[row, on && time("Desde", "nightFrom", from), on && time("Hasta", "nightTo", to)].filter(Boolean));
  };
  draw();
  return box;
}

/** The share sheet is the reliable way to keep a file from an installed web app on iPhone. */
async function save(name, type, content) {
  const file = new File([content], name, { type });
  // iPad reports itself as a Mac.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "Archivo listo.";
    } catch (e) {
      if (e.name === "AbortError") return "";
    }
  }
  const url = URL.createObjectURL(file);
  const link = h("a", { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return "Archivo guardado.";
}

function dataCard(ctx) {
  const status = h("p", { class: "d-message", role: "status" });
  const stamp = () => toIso(todayDay());
  const run = async (name, type, make) => {
    try {
      status.textContent = await save(name, type, make());
    } catch {
      status.textContent = "No se pudo guardar el archivo.";
    }
  };

  const wipe = secondaryButton("Borrar mis datos", {
    icon: "trash_2",
    onclick: async () => {
      status.textContent = "";
      if (!isSignedIn()) {
        status.textContent = "Para borrar tus datos, entra primero en tu cuenta.";
        return;
      }
      const first = await confirmDialog("Borrar mis datos",
        "Se borrarán tus registros de Luna en la nube y en este dispositivo, y se cerrará la sesión. Tu usuario (el mismo de ProDo) no se elimina.",
        "Continuar");
      if (!first) return;
      const days = Object.keys(getState().logs).length;
      const second = await confirmDialog("¿Seguro que quieres borrar todo?",
        "Esto no se puede deshacer" + (days === 0 ? "." : `. Tienes ${days} días registrados.`),
        "Borrar definitivamente");
      if (!second) return;
      wipe.disabled = true;
      status.textContent = "Borrando…";
      let error;
      try {
        // Local data stays if the cloud copy could not be deleted, so she can try again.
        error = await wipeRemote();
        if (!error) await signOut();
      } catch {
        error = "No se pudo completar. Revisa tu conexión e inténtalo otra vez.";
      }
      wipe.disabled = false;
      if (error) {
        status.textContent = error;
        return;
      }
      ctx.go("#/cuenta");
      ctx.rerender();
    },
  });

  const box = card(fold("Exportar o borrar mis datos", "download",
    muted("El archivo exportado no tiene contraseña: guárdalo en un lugar privado."),
    secondaryButton("Exportar copia completa (JSON)", {
      icon: "download",
      onclick: () => run(`luna-${stamp()}.json`, "application/json", exportJson),
    }),
    secondaryButton("Exportar para hoja de cálculo (CSV)", {
      icon: "download",
      onclick: () => run(`luna-${stamp()}.csv`, "text/csv", exportCsv),
    }),
    wipe,
    status));
  box.classList.add("in-lone");
  return box;
}

function aboutCard(minor) {
  return card(
    fact("info", "Luna calcula estimaciones a partir de lo que registras. Los ciclos cambian y las fechas pueden fallar."),
    fact("stethoscope", minor
      ? "Luna no reemplaza a un profesional de salud: si algo te preocupa, coméntalo con un adulto de confianza o con un médico."
      : "No es un método anticonceptivo ni ayuda a saber que un día no hay riesgo de embarazo. Tampoco reemplaza a un profesional de salud: si algo te preocupa, consúltalo."),
    fold("Privacidad y versión web", "lock",
      fact("cloud", "Tus datos se guardan en este dispositivo y en la nube (el mismo servidor y usuario que ProDo, en un espacio propio de Luna)."),
      fact("eye", "La persona con quien compartes ve solo lo que actives; tus notas nunca."),
      fact("smartphone", "La versión web no tiene bloqueo con PIN, widgets ni asistente.")),
    /Android/.test(navigator.userAgent) &&
      h("a", { class: "btn", href: "/descargas/Luna.apk" }, "Descargar la app para Android"));
}
