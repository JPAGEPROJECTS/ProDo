// Touch gestures: swipe between months or days, back from the left edge and pull to refresh.
import { h, icon } from "/luna/ui.js";

const EDGE = 30;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const typing = (target) => target.closest?.("input, textarea, select, dialog");

/** Calls back once per horizontal swipe. Swipes from the screen edge are left for "back". */
export function onSwipe(el, onLeft, onRight) {
  let start = null;
  el.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    start = e.touches.length === 1 && t.clientX > EDGE && !typing(e.target)
      ? { x: t.clientX, y: t.clientY, time: Date.now() } : null;
  }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const quick = Date.now() - start.time < 700;
    start = null;
    if (quick && Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) / 2) (dx < 0 ? onLeft : onRight)();
  }, { passive: true });
}

/**
 * [canRefresh] says whether the current screen may be pulled; [refresh] resolves to the message to show.
 * [canBack] says whether there is somewhere to go back to.
 */
export function startGestures({ canBack, back, canRefresh, refresh }) {
  if (!standalone()) return; // Safari already has both gestures.

  const bubble = h("div", { class: "pull", role: "status", hidden: true });
  document.body.append(bubble);
  let start = null;
  let popped = 0;
  let loading = false;
  addEventListener("popstate", () => { popped = Date.now(); });

  const show = (text, iconName = "refresh_cw") => {
    bubble.replaceChildren(icon(iconName, 18), h("span", null, text));
    bubble.hidden = false;
  };

  addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    start = e.touches.length === 1 && !typing(e.target)
      ? { x: t.clientX, y: t.clientY, top: (document.querySelector("#app > :first-child")?.scrollTop ?? 0) <= 0, time: Date.now() } : null;
  }, { passive: true });
  addEventListener("touchmove", (e) => {
    if (!start || loading || !start.top || !canRefresh()) return;
    const t = e.touches[0];
    const dy = t.clientY - start.y;
    if (dy > 40 && Math.abs(t.clientX - start.x) < dy / 2) show(dy > 110 ? "Suelta para actualizar" : "Desliza para actualizar");
    else bubble.hidden = true;
  }, { passive: true });
  addEventListener("touchend", (e) => {
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const from = start;
    start = null;
    if (from.x <= EDGE && dx > 70 && Math.abs(dy) < dx / 2 && canBack()) {
      // iOS may handle the edge swipe itself: only act if nothing happened.
      setTimeout(() => { if (popped < from.time) back(); }, 350);
    }
    if (loading) return;
    if (from.top && canRefresh() && dy > 110 && Math.abs(dx) < dy / 2) {
      loading = true;
      show("Actualizando…");
      refresh().then((text) => show(text, "check")).finally(() => setTimeout(() => {
        bubble.hidden = true;
        loading = false;
      }, 1800));
    } else bubble.hidden = true;
  }, { passive: true });
}
