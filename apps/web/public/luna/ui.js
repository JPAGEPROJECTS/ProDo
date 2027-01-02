// UI kit shared by every screen. Text always goes in as text nodes, never as HTML.
import { ICONS } from "/luna/icons.js";
import { getPref } from "/luna/data.js";

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false || child === "") continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

export function icon(name, size = 20, label) {
  const holder = document.createElement("span");
  // Constant markup from icons.js, never user data.
  holder.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ICONS.circle ?? ""}</svg>`;
  const svg = holder.firstChild;
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.classList.add("icon");
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else svg.setAttribute("aria-hidden", "true");
  return svg;
}

export const title = (t) => h("h1", { class: "title" }, t);
export const label = (t) => h("p", { class: "label" }, t);
export const muted = (t) => h("p", { class: "muted" }, t);
export const card = (...children) => h("section", { class: "card" }, ...children);

export const header = (text, backHref) =>
  h("header", { class: "row header" },
    backHref && h("a", { class: "icon-btn", href: backHref, "aria-label": "Volver" }, icon("arrow_left", 24)),
    h("h1", { class: "grow" }, text));

export const empty = (iconName, text) => h("div", { class: "empty" }, icon(iconName, 40), h("p", null, text));

function button(cls, text, { icon: iconName, onclick, disabled, type } = {}) {
  return h("button", { class: cls, type: type ?? "button", disabled, onclick },
    iconName && icon(iconName, 20), h("span", null, text));
}
export const primaryButton = (text, options) => button("btn btn-primary", text, options);
export const secondaryButton = (text, options) => button("btn", text, options);

export const iconButton = (iconName, ariaLabel, onclick) =>
  h("button", { class: "icon-btn", type: "button", "aria-label": ariaLabel, onclick }, icon(iconName, 24));

function chipGroup(map, isOn, onClick) {
  const chips = Object.entries(map).map(([code, text]) => {
    const chip = h("button", { class: "chip", type: "button", "aria-pressed": String(isOn(code)) }, text);
    chip.addEventListener("click", () => {
      onClick(code);
      chips.forEach(([c, el]) => el.setAttribute("aria-pressed", String(isOn(c))));
    });
    return [code, chip];
  });
  return h("div", { class: "chips", role: "group" }, chips.map(([, el]) => el));
}

/** Single choice. With toggle, tapping the selected chip clears it and reports null. */
export function choices(map, selected, onSelect, { toggle = false } = {}) {
  let current = selected === null || selected === undefined ? null : String(selected);
  return chipGroup(map, (code) => code === current, (code) => {
    current = toggle && code === current ? null : code;
    onSelect(current);
  });
}

export function multiChoices(map, selected, onChange) {
  const current = new Set(selected);
  return chipGroup(map, (code) => current.has(code), (code) => {
    if (!current.delete(code)) current.add(code);
    onChange([...current]);
  });
}

export function switchRow(text, checked, onChange, { subtitle, disabled } = {}) {
  let on = !!checked;
  const row = h("button", { class: "switch-row", type: "button", role: "switch", "aria-checked": String(on), disabled },
    h("span", { class: "grow" }, h("span", { class: "switch-title" }, text), subtitle && h("span", { class: "muted" }, subtitle)),
    h("span", { class: "switch", "aria-hidden": "true" }));
  row.addEventListener("click", () => {
    on = !on;
    row.setAttribute("aria-checked", String(on));
    onChange(on);
  });
  return row;
}

export function field(labelText, value, onInput, options = {}) {
  const { type = "text", inputmode, multiline, maxlength, autocomplete, onEnter } = options;
  const input = h(multiline ? "textarea" : "input", {
    type: multiline ? undefined : type, inputmode, maxlength, autocomplete, rows: multiline ? 3 : undefined,
  });
  input.value = value ?? "";
  input.addEventListener("input", () => onInput?.(input.value));
  if (onEnter && !multiline) {
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        onEnter();
      }
    });
  }
  const wrap = h("label", { class: "field" }, h("span", null, labelText), input);
  wrap.input = input;
  return wrap;
}

export function confirmDialog(titleText, text, okText) {
  return new Promise((resolve) => {
    const dialog = h("dialog", { class: "dialog", "aria-label": titleText },
      h("h2", null, titleText),
      h("p", { class: "muted" }, text),
      h("div", { class: "stack" },
        primaryButton(okText, { onclick: () => dialog.close("ok") }),
        secondaryButton("Cancelar", { onclick: () => dialog.close("") })));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "ok");
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

// Dates: days are epoch-day integers, formatted in UTC so they never shift.
const format = (options) => {
  const f = new Intl.DateTimeFormat("es", { timeZone: "UTC", ...options });
  return (day) => f.format(new Date(day * 86400000));
};
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dayMonth = format({ day: "numeric", month: "long" });
const weekday = format({ weekday: "long" });
const monthYear = format({ month: "long", year: "numeric" });
const month = format({ month: "numeric" });

export const fmtDate = (day) => dayMonth(day);
export const fmtWeekday = (day) => capital(`${weekday(day)} ${dayMonth(day)}`);
export const fmtMonth = (day) => capital(monthYear(day).replace(" de ", " "));
export function fmtRange(r) {
  if (r.start === r.end) return `el ${fmtDate(r.start)}`;
  const sameMonth = month(r.start) === month(r.end);
  return `entre el ${sameMonth ? new Date(r.start * 86400000).getUTCDate() : fmtDate(r.start)} y el ${fmtDate(r.end)}`;
}
export const fmtDays = (n) => (n === 1 ? "1 día" : `${n} días`);

// Appearance. Base colors live in styles.css; only the chosen accent is set here.
const ON_DARK = { "#B4543A": "#E58B6D", "#8A3B5C": "#D98BAA", "#2F6B52": "#7FC1A0", "#946312": "#E0B25C", "#2F6178": "#85BBD3" };
const systemDark = matchMedia("(prefers-color-scheme: dark)");

export function applyAppearance() {
  const theme = getPref("theme") || "system";
  const dark = nightNow() || theme === "dark" || (theme === "system" && systemDark.matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  const accent = String(getPref("accent") || "#B4543A").toUpperCase();
  const known = ON_DARK[accent] ? accent : "#B4543A";
  // The terracotta of the app is slightly deepened here: as text on paper it falls short of 4.5:1.
  root.style.setProperty("--accent", dark ? ON_DARK[known] : known === "#B4543A" ? "#AB4D34" : known);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? "#1A1418" : "#F6EFE4"));
}
systemDark.addEventListener("change", applyAppearance);
// Coming back to the app: "Oscuro de noche" may have started or ended meanwhile.
document.addEventListener("visibilitychange", applyAppearance);
addEventListener("pageshow", applyAppearance);

/** "Oscuro de noche" settings of this device. */
export const nightPrefs = () => ({
  on: getPref("night") === true,
  from: getPref("nightFrom") || globalThis.LunaNight.DEFAULT_FROM,
  to: getPref("nightTo") || globalThis.LunaNight.DEFAULT_TO,
});

let nightTimer;
/** True inside the night hours. Also plans the repaint for when they start or end. */
function nightNow() {
  clearTimeout(nightTimer);
  const { on, from, to } = nightPrefs();
  if (!on) return false;
  const night = globalThis.LunaNight;
  const now = new Date();
  const wait = night.msToBoundary(now, night.minutes(from), night.minutes(to));
  if (wait !== null) nightTimer = setTimeout(applyAppearance, wait + 500);
  return night.isNight(now.getHours() * 60 + now.getMinutes(), night.minutes(from), night.minutes(to));
}

// Install hint. iPhone and iPad only install from the Share menu; Chrome offers its own prompt.
const HINT_KEY = "luna-web:install-hint";
let installEvent = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvent = e;
});

export function installHint() {
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (standalone || localStorage.getItem(HINT_KEY)) return null;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!ios && !installEvent) return null;

  const box = card(
    h("div", { class: "row" }, icon("smartphone", 24), h("h2", { class: "grow" }, "Instalar Luna como app"),
      iconButton("x", "No mostrar más", () => {
        localStorage.setItem(HINT_KEY, "1");
        box.remove();
      })));
  if (ios) {
    const otherBrowser = /CriOS|FxiOS|EdgiOS|FBAN|FBAV|Instagram|WhatsApp|Line\//.test(ua);
    box.append(
      h("ol", { class: "steps" },
        otherBrowser && h("li", null, "Abre esta página en Safari."),
        h("li", null, "Toca Compartir ", icon("share_2", 18), " en Safari (si no lo ves, está en el botón de tres puntos)."),
        h("li", null, "Elige Añadir a pantalla de inicio."),
        h("li", null, "Toca Añadir.")),
      muted("Al abrirla desde el icono tendrás que entrar otra vez con tu cuenta."));
  } else {
    box.append(primaryButton("Instalar", {
      icon: "download",
      onclick: async () => {
        await installEvent.prompt();
        installEvent = null;
        box.remove();
      },
    }));
  }
  return box;
}
