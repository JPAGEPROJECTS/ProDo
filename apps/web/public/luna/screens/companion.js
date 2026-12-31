// Companion mode: the whole app is about the person who shares with me, read only.
import { getState, saveProfile, shares, acceptInvite, getPref, setPref, subscribe, isSignedIn } from "/luna/data.js";
import {
  h, title, label, muted, card, empty, primaryButton, secondaryButton, choices, field, confirmDialog,
} from "/luna/ui.js";
import { partner } from "/luna/screens/partner.js";
import { inbox, gestureCard } from "/luna/screens/notes.js";

/** Accepted shares where I am the viewer; kept so tabs do not flash while reloading. */
let known = null;
// Another account on this phone must not see the previous list.
subscribe(() => {
  if (!isSignedIn()) known = null;
});

async function incoming() {
  known = (await shares()).filter((s) => !s.mine && s.accepted);
  return known;
}

/**
 * Called after using a code. With nothing of their own written down, they only came to accompany;
 * otherwise they are asked. Nothing is ever deleted. Returns true when the mode was turned on.
 */
export async function offerCompanion() {
  const { profile, logs } = getState();
  if (profile.companion) return true;
  const ok = !Object.keys(logs).length || await confirmDialog("¿Usar Luna solo para acompañar?",
    "Verás su ciclo al abrir la app. Lo que anotaste se conserva y puedes volver en Ajustes.", "Sí, solo acompañar");
  if (ok) saveProfile({ companion: true });
  return ok;
}

/** Card for Today of someone who tracks their own cycle and also gets one shared. */
export function sharedWithMe(ctx) {
  const box = h("div", { class: "stack" });
  const draw = () => {
    const share = known?.[0];
    if (!share) return box.replaceChildren();
    const only = !Object.keys(getState().logs).length;
    box.replaceChildren(card(
      label(`${share.otherName} comparte contigo`),
      primaryButton("Ver su ciclo", { icon: "eye", onclick: () => ctx.go(`#/ver/${encodeURIComponent(share.id)}`) }),
      only && secondaryButton("Usar Luna solo para acompañar", {
        icon: "heart_handshake",
        onclick: () => {
          saveProfile({ companion: true });
          ctx.rerender();
        },
      })));
  };
  draw();
  incoming().then(draw, () => {});
  return box;
}

function screen(ctx, part) {
  const holder = h("div");

  function code() {
    const note = h("div", { "aria-live": "polite" });
    const input = field("Código", "", () => {}, { autocomplete: "off", maxlength: 20, onEnter: () => redeem() });
    input.input.setAttribute("autocapitalize", "characters");
    input.input.setAttribute("spellcheck", "false");
    let busy = false;
    async function redeem() {
      const typed = input.input.value.trim();
      if (busy || !typed) return;
      busy = true;
      const error = await acceptInvite(typed).catch((e) => e.message);
      busy = false;
      if (error) return note.replaceChildren(muted(error));
      known = null;
      load();
    }
    return card(input, primaryButton("Usar código", { icon: "key_round", onclick: redeem }), note);
  }

  function page(...nodes) {
    holder.replaceChildren(h("div", { class: "page" }, ...nodes));
  }

  function show() {
    if (!known.length) {
      page(title("Acompañar"),
        empty("users", "Todavía nadie comparte su ciclo contigo. Pídele su código y escríbelo aquí."),
        code(),
        secondaryButton("Quiero llevar mi propio ciclo", {
          icon: "droplet",
          onclick: () => {
            saveProfile({ companion: false });
            ctx.rerender();
          },
        }));
      return;
    }
    const share = known.find((s) => s.id === getPref("watching")) ?? known[0];
    const picker = () => known.length > 1 && choices(
      Object.fromEntries(known.map((s) => [s.id, s.otherName])), share.id,
      (id) => {
        setPref("watching", id);
        show();
      });
    holder.replaceChildren(partner(ctx, share.id, {
      part,
      heading: (view) => [
        title(part === "calendar" ? "Su calendario" : part === "insights" ? "Su análisis" : view?.ownerName || share.otherName),
        picker(),
        part === "summary" && inbox(),
      ].filter(Boolean),
      footer: part === "summary" ? () => [gestureCard(share)] : undefined,
    }));
  }

  async function load() {
    if (known) show();
    else page(h("div", { role: "status" }, muted("Cargando…")));
    const before = JSON.stringify(known);
    try {
      await incoming();
    } catch (e) {
      if (!known) {
        page(empty("cloud_off", e.message || "Sin conexión. Inténtalo de nuevo."),
          secondaryButton("Reintentar", { icon: "refresh_cw", onclick: load }));
      }
      return;
    }
    if (JSON.stringify(known) !== before) show();
  }

  load();
  return holder;
}

export const companionHome = (ctx) => screen(ctx, "summary");
export const companionCalendar = (ctx) => screen(ctx, "calendar");
export const companionInsights = (ctx) => screen(ctx, "insights");
