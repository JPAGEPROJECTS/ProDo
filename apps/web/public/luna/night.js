// "Oscuro de noche" (same rules as domain/Night.kt). A classic script: it also paints the first
// frame, before any module runs, so a night launch never flashes light.
(() => {
  const DEFAULT_FROM = "20:00";
  const DEFAULT_TO = "06:00";
  const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

  /** From is included, to is excluded, the range may cross midnight. Equal times never match. */
  function isNight(minute, from, to) {
    if (from === to) return false;
    return from < to ? minute >= from && minute < to : minute >= from || minute < to;
  }

  /** Milliseconds from now (a Date) to the next start or end, or null when there is none. */
  function msToBoundary(now, from, to) {
    if (from === to) return null;
    const waits = [from, to].flatMap((m) => [0, 1].map((days) =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, Math.floor(m / 60), m % 60) - now));
    return Math.min(...waits.filter((ms) => ms > 0));
  }

  /** "8:00 p. m." */
  function label(hhmm) {
    const minute = minutes(hhmm);
    const hour = ((Math.floor(minute / 60) + 11) % 12) + 1;
    return `${hour}:${String(minute % 60).padStart(2, "0")} ${minute < 720 ? "a. m." : "p. m."}`;
  }

  globalThis.LunaNight = { DEFAULT_FROM, DEFAULT_TO, minutes, isNight, msToBoundary, label };

  if (typeof document === "undefined") return;
  const pref = (key) => {
    try {
      return JSON.parse(localStorage.getItem(`luna-web:pref:${key}`));
    } catch {
      return null;
    }
  };
  const now = new Date();
  const night = pref("night") === true && isNight(now.getHours() * 60 + now.getMinutes(),
    minutes(pref("nightFrom") || DEFAULT_FROM), minutes(pref("nightTo") || DEFAULT_TO));
  const theme = pref("theme") || "system";
  const dark = night || theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#1A1418" : "#F6EFE4");
})();
