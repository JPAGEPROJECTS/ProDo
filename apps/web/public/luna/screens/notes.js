// Short messages between the two people of a share.
import { getState, isSignedIn, shares, sendGesture, myGestures, seeGestures } from "/luna/data.js";
import { h, icon, label, muted, card, primaryButton, secondaryButton, choices, field } from "/luna/ui.js";

const PRESETS = {
  "Pienso en ti": "Pienso en ti",
  "¿Cómo te sientes?": "¿Cómo te sientes?",
  "Te quiero": "Te quiero",
  "¿Te llevo algo?": "¿Te llevo algo?",
};

export function gestureCard(share) {
  const note = h("div", { "aria-live": "polite" });
  const input = field("O escribe el tuyo", "", () => {}, { maxlength: 140, autocomplete: "off", onEnter: () => send(input.input.value) });
  let busy = false;
  async function send(text) {
    const message = String(text).trim();
    if (busy || !message) return;
    busy = true;
    const error = await sendGesture(share.id, message);
    busy = false;
    if (!error) input.input.value = "";
    note.replaceChildren(muted(error ?? "Enviado."));
  }
  return card(
    label(`Un detalle para ${share.otherName}`),
    choices(PRESETS, null, (text) => send(text)),
    input,
    secondaryButton("Enviar", { icon: "heart_handshake", onclick: () => send(input.input.value) }),
    note);
}

/** Unread messages; empty when there are none. */
export function inbox() {
  const box = h("div", { class: "stack" });
  if (!isSignedIn()) return box;
  myGestures().then((list) => {
    if (!list.length) return;
    const unread = card(
      h("div", { class: "row" }, icon("message_circle", 24), label(list.length === 1 ? "Mensaje nuevo" : `${list.length} mensajes nuevos`)),
      ...list.map((m) => h("div", { class: "p-message" }, h("strong", {}, `${m.from || "Tu pareja"}: `), m.message)),
      primaryButton("Entendido", { icon: "check", onclick: async () => { if (!(await seeGestures())) box.replaceChildren(); } }));
    unread.classList.add("p-inbox");
    box.replaceChildren(unread);
  }, () => {});
  return box;
}

let viewers = null;
/** For the owner: a message to whoever sees their cycle. Today keeps it collapsed. */
export function sendToViewer() {
  const box = h("div", { class: "stack" });
  const draw = () => box.replaceChildren(...(viewers?.length && !getState().profile.companion ? [gestureCard(viewers[0])] : []));
  draw();
  if (isSignedIn() && !viewers) {
    shares().then((list) => {
      viewers = list.filter((s) => s.mine && s.accepted);
      draw();
    }, () => {});
  }
  return box;
}
