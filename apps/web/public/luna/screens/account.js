// Sign in, sign up and "my account". Mirrors Account.kt; on the web the account is required.
import { getState, getEmail, isSignedIn, signIn, signOut, requestSync, changePassword, getLastSync } from "/luna/data.js";
import {
  h, label, muted, card, header, primaryButton, secondaryButton, field, confirmDialog, installHint,
} from "/luna/ui.js";

const OFFLINE = "No se pudo completar. Revisa tu conexión e inténtalo otra vez.";

export function account(ctx) {
  const root = h("div", { class: "page" });
  let email = getEmail() ?? "";
  let password = "";

  const status = h("p", { class: "d-message", role: "status" });
  const say = (text) => { status.textContent = text ?? ""; };

  /** Disables the buttons while something is in flight. */
  async function busy(button, waiting, work) {
    const buttons = [...root.querySelectorAll("button")];
    const text = button.lastChild.textContent;
    buttons.forEach((b) => { b.disabled = true; });
    button.lastChild.textContent = waiting;
    say("");
    try {
      await work();
    } catch {
      say(OFFLINE);
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
      button.lastChild.textContent = text;
    }
  }

  function passwordCard() {
    let next = "";
    const note = h("p", { class: "d-message", role: "status" });
    const input = field("Contraseña nueva", "", (v) => { next = v; }, { type: "password", autocomplete: "new-password" });
    input.input.name = "new-password";
    const user = h("input", { type: "email", autocomplete: "username", hidden: true });
    user.value = getEmail() ?? "";
    const change = secondaryButton("Cambiar contraseña", { icon: "key_round", type: "submit" });
    return card(
      label("Contraseña"),
      muted("Es la misma cuenta que ProDo: el cambio vale para las dos."),
      h("form", {
        class: "stack", novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          if (next.length < 6) { note.textContent = "La contraseña debe tener 6 caracteres o más."; return; }
          change.disabled = true;
          const error = await changePassword(next);
          change.disabled = false;
          note.textContent = error ?? "Contraseña cambiada.";
          if (!error) { input.input.value = ""; next = ""; }
        },
      }, user, input, change, note));
  }

  function signedIn() {
    const unsent = getState().outbox.length;
    const saved = muted(unsent === 0 ? "Todo está respaldado." : `Cambios sin subir: ${unsent}`);
    const sync = secondaryButton("Sincronizar ahora", {
      icon: "refresh_cw",
      onclick: () => busy(sync, "Sincronizando…", async () => {
        const ok = await requestSync();
        if (!isSignedIn()) return render("Tu sesión venció. Vuelve a entrar.");
        const left = getState().outbox.length;
        saved.textContent = left === 0 ? "Todo está respaldado." : `Cambios sin subir: ${left}`;
        say(ok ? "Sincronizado." : OFFLINE);
      }),
    });
    const leave = secondaryButton("Cerrar sesión", {
      icon: "log_out",
      onclick: async () => {
        const pending = getState().outbox.length;
        const ok = await confirmDialog("Cerrar sesión",
          pending === 0 ? "Los datos se quitan de este dispositivo. La copia de tu cuenta se conserva."
            : `Hay cambios sin subir (${pending}) que se perderán. Sincroniza primero si quieres conservarlos. Los datos se quitan de este dispositivo.`,
          "Cerrar sesión");
        if (!ok) return;
        await busy(leave, "Cerrando…", async () => {
          await signOut();
          email = "";
          password = "";
          render();
        });
      },
    });
    return [
      header("Cuenta", "#/ajustes"),
      card(label("Sesión iniciada"), h("p", { class: "d-email" }, getEmail() ?? ""), saved),
      primaryButton(getState().profile.companion ? "Códigos y accesos" : "Compartir mi ciclo", { icon: "users", onclick: () => ctx.go("#/compartir") }),
      sync,
      getLastSync() ? muted(`Última sincronización: ${new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" }).format(getLastSync())}`) : null,
      passwordCard(),
      leave,
      status,
    ];
  }

  function signedOut() {
    const previous = getEmail();
    let enterButton;
    let createButton;

    async function submit(create) {
      const address = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return say("Escribe un correo válido.");
      if (password.length < 6) return say("La contraseña debe tener 6 caracteres o más.");
      say("");
      const state = getState();
      const hasData = state.profile.onboarded || Object.keys(state.logs).length > 0 || state.intimacies.length > 0;
      if (previous && previous.toLowerCase() !== address.toLowerCase() && hasData) {
        const pending = state.outbox.length;
        const ok = await confirmDialog("Cambiar de cuenta",
          `Los datos de ${previous} se quitarán de este dispositivo` +
          (pending === 0 ? "." : `, incluidos los cambios sin subir (${pending}).`),
          "Continuar");
        if (!ok) return;
      }
      if (create) {
        const ok = await confirmDialog("Revisa tu correo",
          `Vas a crear la cuenta con: ${address}. Comprueba que esté bien escrito.`, "Está bien");
        if (!ok) return;
      }
      await busy(create ? createButton : enterButton, "Un momento…", async () => {
        const error = await signIn(address, password, create);
        if (error) return say(error);
        password = "";
        ctx.go("#/hoy");
      });
    }

    enterButton = primaryButton("Entrar", { icon: "log_in", type: "submit" });
    createButton = secondaryButton("Crear cuenta", { icon: "user_plus", type: "button", onclick: () => submit(true) });
    const mail = field("Correo", email, (v) => { email = v; }, { type: "email", inputmode: "email", autocomplete: "username" });
    mail.input.name = "email";
    const secret = field("Contraseña", password, (v) => { password = v; }, { type: "password", autocomplete: "current-password" });
    secret.input.name = "password";
    const form = h("form", { class: "stack", novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(false); } },
      mail,
      secret,
      status,
      enterButton,
      createButton,
      muted("¿Olvidaste tu contraseña? Si tu iPhone la guardó, búscala en Ajustes, Contraseñas."));

    return [
      header("Luna"),
      muted("Entra con tu cuenta para guardar tus datos y compartir tu ciclo. Si ya usas ProDo o la app de Luna, usa el mismo correo y contraseña."),
      installHint(),
      card(label("Escribe bien tu correo"), muted("No se envía ningún correo de verificación. Si lo escribes mal, no podrás recuperar la cuenta.")),
      previous && muted(`La sesión de ${previous} se cerró. Entra otra vez para seguir respaldando; tus datos siguen en este dispositivo.`),
      form,
    ];
  }

  function render(message) {
    say(message);
    root.replaceChildren(...(isSignedIn() ? signedIn() : signedOut()).filter(Boolean));
  }

  render();
  return root;
}
