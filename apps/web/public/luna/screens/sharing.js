// Port of screens/Sharing.kt.
import { getState, isSignedIn, createInvite, acceptInvite, shares, updateShare, removeShare } from "/luna/data.js";
import { offerCompanion } from "/luna/screens/companion.js";
import { isMinor } from "/luna/engine.js";
import {
  h, icon, label, muted, card, header, empty, primaryButton, secondaryButton, switchRow, field, confirmDialog, fmtDate,
} from "/luna/ui.js";

const OFFLINE = "Sin conexión. Inténtalo de nuevo.";

/** Minors never share relations or the fertile window; the window needs the cycle. */
const clean = (p, minor) => ({ ...p, fertile: p.fertile && p.cycle && !minor, intimacy: p.intimacy && !minor,
  log_intimacy: p.log_intimacy && !minor });
const sharesNothing = (p) => !p.cycle && !p.fertile && !p.symptoms && !p.mood && !p.intimacy && !p.log_day && !p.log_intimacy;

const ICON = {
  cycle: "droplet", fertile: "sprout", symptoms: "activity", mood: "smile", intimacy: "heart",
  log_day: "notebook_pen", log_intimacy: "pencil",
};

/** What the other person sees and may write, as icon tags. */
function summary(p) {
  const tags = (heading, items) => h("div", { class: "in-perms" },
    h("span", { class: "in-perms-name" }, heading),
    items.filter(([key]) => p[key]).map(([key, text]) => h("span", { class: "in-tag" }, icon(ICON[key], 16), text)));
  const sees = [["cycle", "ciclo"], ["fertile", "días fértiles"], ["symptoms", "síntomas"], ["mood", "ánimo"],
    ["intimacy", "relaciones"]];
  const writes = [["log_day", "tu día"], ["log_intimacy", "relaciones"]];
  return h("div", { class: "stack" },
    sees.some(([key]) => p[key]) ? tags("Ve", sees) : muted("No ve nada."),
    writes.some(([key]) => p[key]) && tags("Puede anotar", writes));
}

/** Permission switches. They are rebuilt on change because "Días fértiles" depends on "Ciclo". */
function permSwitches(initial, minor, onChange) {
  const box = h("div", { class: "stack" });
  let perms = { ...initial };
  const draw = () => {
    const focusable = () => [...box.querySelectorAll("input,button")];
    const focused = focusable().indexOf(document.activeElement);
    const row = (key, text, subtitle, options = {}) => {
      const el = switchRow(text, options.checked ?? perms[key], (on) => {
        perms = { ...perms, [key]: on };
        onChange(perms);
        draw();
      }, { subtitle, disabled: options.disabled });
      el.prepend(h("span", { class: "in-ico" }, icon(ICON[key], 20)));
      return el;
    };
    box.replaceChildren(...[
      label("Puede ver"),
      row("cycle", "Ciclo y periodo", "Fase, día del ciclo y próxima regla"),
      !minor && row("fertile", "Días fértiles", "Estimados, no sirven como anticonceptivo",
        { checked: perms.fertile && perms.cycle, disabled: !perms.cycle }),
      row("symptoms", "Síntomas", "Dolor, flujo de la regla y síntomas"),
      row("mood", "Estado de ánimo"),
      !minor && row("intimacy", "Relaciones", "Fechas y protección. Apagado por defecto"),
      label("Puede anotar"),
      row("log_day", "Puede anotar mi día", "Sangrado, dolor y ánimo; también los verá"),
      !minor && row("log_intimacy", "Puede registrar relaciones", "Quedan anotadas en tu registro"),
    ].filter(Boolean));
    if (focused >= 0) focusable()[focused]?.focus();
  };
  draw();
  return box;
}

function codeBlock(code) {
  const copy = secondaryButton("Copiar código", {
    icon: "copy",
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(code);
        copy.lastChild.textContent = "Copiado";
      } catch {
        copy.lastChild.textContent = "No se pudo copiar";
      }
    },
  });
  return h("div", { class: "stack" },
    h("div", { class: "e-code" }, code),
    copy,
    navigator.share && secondaryButton("Enviar código", {
      icon: "share_2",
      onclick: () => navigator.share({ text: `Mi código de Luna es: ${code}` }).catch(() => {}),
    }));
}

function expiryText(expiresAt) {
  const d = new Date(expiresAt);
  if (Number.isNaN(d.getTime())) return null;
  return `Vence el ${fmtDate(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000)}.`;
}

export function sharing(ctx) {
  const minor = isMinor(getState().profile);
  const person = minor ? "persona de confianza" : "pareja";
  const companion = getState().profile.companion;
  const page = h("div", { class: "page" }, header("Compartir", "#/hoy"));

  if (!isSignedIn()) {
    page.append(
      empty("users", "Para compartir un ciclo, o ver el que compartan contigo, necesitas una cuenta."),
      primaryButton("Entrar o crear cuenta", { icon: "log_in", onclick: () => ctx.go("#/cuenta") }));
    return page;
  }

  let perms = { cycle: true, fertile: false, symptoms: false, mood: false, intimacy: false };
  let busy = false;
  let list = null;

  const inviteBox = h("div", { class: "stack" });
  const inviteNote = h("div", { "aria-live": "polite" });
  const codeNote = h("div", { "aria-live": "polite" });
  const listBox = h("div", { class: "stack" });
  const say = (box, text) => box.replaceChildren(...(text ? [muted(text)] : []));

  const create = primaryButton("Crear código", {
    icon: "user_plus",
    onclick: async () => {
      const chosen = clean(perms, minor);
      setBusy(true);
      say(inviteNote, null);
      inviteBox.replaceChildren();
      try {
        const invite = await createInvite(chosen);
        const expires = expiryText(invite.expires_at);
        inviteBox.replaceChildren(card(
          label(`Código para tu ${person}`),
          codeBlock(invite.code),
          expires && muted(expires),
          muted("La otra persona abre Luna (la app o la web), entra con su cuenta y escribe este código en Compartir.")));
        load();
      } catch (e) {
        say(inviteNote, e.message || OFFLINE);
      }
      setBusy(false);
    },
  });

  const codeField = field("Código", "", () => syncRedeem(), {
    autocomplete: "off", maxlength: 20, onEnter: () => redeem(),
  });
  codeField.input.setAttribute("autocapitalize", "characters");
  codeField.input.setAttribute("spellcheck", "false");
  const useCode = secondaryButton("Usar código", { icon: "key_round", disabled: true, onclick: () => redeem() });

  function syncRedeem() {
    useCode.disabled = busy || !codeField.input.value.trim();
  }

  function setBusy(value) {
    busy = value;
    create.disabled = busy || sharesNothing(clean(perms, minor));
    create.lastChild.textContent = busy ? "Un momento…" : "Crear código";
    syncRedeem();
    for (const b of listBox.querySelectorAll("button")) b.disabled = busy;
  }

  /** Runs a change and reloads the list when it works. */
  async function change(note, action) {
    setBusy(true);
    say(note, null);
    let error;
    try {
      error = await action();
    } catch (e) {
      error = e.message || OFFLINE;
    }
    setBusy(false);
    say(note, error);
    if (!error) load();
    return !error;
  }

  async function redeem() {
    const typed = codeField.input.value.trim();
    if (busy || !typed) return;
    if (await change(codeNote, () => acceptInvite(typed))) {
      codeField.input.value = "";
      syncRedeem();
      say(codeNote, "Listo. Ya aparece en la lista de abajo.");
      if (await offerCompanion()) ctx.go("#/hoy");
    }
  }

  const listNote = h("div", { "aria-live": "polite" });

  function editDialog(share) {
    let draft = clean(share.perms, minor);
    const dialog = h("dialog", { class: "e-dialog", "aria-label": "Qué puede ver" },
      h("h2", { class: "e-heading" }, "Qué puede ver"),
      permSwitches(draft, minor, (p) => { draft = p; }),
      primaryButton("Guardar", {
        onclick: () => {
          dialog.close();
          change(listNote, () => updateShare(share.id, clean(draft, minor)));
        },
      }),
      secondaryButton("Cancelar", { onclick: () => dialog.close() }));
    dialog.addEventListener("close", () => dialog.remove());
    page.append(dialog);
    dialog.showModal();
  }

  async function remove(share) {
    const name = share.otherName || "Esta persona";
    const heading = !share.mine ? "Dejar de ver" : share.accepted ? "Quitar acceso" : "Cancelar invitación";
    const text = !share.mine ? "Ya no verás su ciclo. Para volver a verlo necesitarás un código nuevo."
      : share.accepted ? `${name} dejará de ver tu información.` : "El código dejará de funcionar.";
    if (!(await confirmDialog(heading, text, "Confirmar"))) return;
    inviteBox.replaceChildren();
    change(listNote, () => removeShare(share.id));
  }

  function drawList() {
    const mine = list.filter((s) => s.mine);
    const theirs = list.filter((s) => !s.mine && s.accepted);
    const who = (iconName, name) => h("div", { class: "row in-who" },
      h("span", { class: "in-ico" }, icon(iconName, 20)), h("div", { class: "e-name grow" }, name));
    const own = companion && !mine.length ? [] : [label("Quién ve lo mío"), ...(mine.length ? mine.map((s) => card(
        who(s.accepted ? "user" : "clock", s.accepted ? s.otherName || "Sin nombre" : "Invitación pendiente"),
        summary(s.perms),
        !s.accepted && s.code && codeBlock(s.code),
        h("div", { class: "in-actions" },
          secondaryButton("Cambiar lo que ve", { icon: "pencil", disabled: busy, onclick: () => editDialog(s) }),
          secondaryButton(s.accepted ? "Quitar acceso" : "Cancelar invitación",
            { icon: "user_minus", disabled: busy, onclick: () => remove(s) }))))
        : [muted("Nadie por ahora.")])];
    listBox.replaceChildren(
      ...own,
      label("Quién comparte conmigo"),
      ...(theirs.length ? theirs.map((s) => card(
        who("user", s.otherName || "Sin nombre"),
        primaryButton("Ver su ciclo", { icon: "eye", onclick: () => ctx.go(`#/ver/${encodeURIComponent(s.id)}`) }),
        secondaryButton("Dejar de ver", { icon: "x", disabled: busy, onclick: () => remove(s) })))
        : [muted("Nadie por ahora.")]));
  }

  async function load() {
    if (!list) listBox.replaceChildren(muted("Cargando…"));
    try {
      list = await shares();
      drawList();
    } catch (e) {
      const failure = card(muted(e.message || OFFLINE),
        secondaryButton("Reintentar", { icon: "refresh_cw", onclick: load }));
      if (list) {
        drawList();
        listBox.prepend(failure);
      } else listBox.replaceChildren(failure);
    }
  }

  // Someone who only accompanies has nothing of their own to share.
  if (!companion) {
    page.append(
      h("div", { class: "in-fact" }, icon("shield_check", 20),
        h("p", {}, `Tú eliges qué ve tu ${person}. Tus notas nunca se comparten y puedes quitar el acceso cuando quieras.`)),
      label("Invitar"),
      card(permSwitches(perms, minor, (p) => { perms = p; setBusy(busy); }), create, inviteNote),
      inviteBox);
  }
  page.append(
    label("Tengo un código"),
    card(codeField, useCode, codeNote),
    listNote,
    listBox);
  load();
  return page;
}
