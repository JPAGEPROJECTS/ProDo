"use client";
// "Añadir al calendario": Google Calendar por enlace, o un archivo .ics para cualquier calendario
// (Apple, Outlook, Samsung…). La tarea se agenda a su fecha límite; sin fecha, como día completo hoy.
import { Browser } from "@capacitor/browser";
import { baseWeb } from "./actualizacion";
import { esNativo } from "./plataforma";

export type TareaCalendario = {
  id: string;
  titulo: string;
  fecha_limite: string | null;
};

const DURACION_MIN = 30;
const p = (n: number) => String(n).padStart(2, "0");

/** 2026-12-19T15:00:00Z → 20261219T150000Z */
function utc(d: Date) {
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}00Z`;
}
/** Fecha local sin hora: 20261219 */
function dia(d: Date) {
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

function rango(t: TareaCalendario) {
  if (t.fecha_limite) {
    const fin = new Date(t.fecha_limite);
    // El evento termina a la hora límite
    const inicio = new Date(fin.getTime() - DURACION_MIN * 60_000);
    return { todoElDia: false, inicio: utc(inicio), fin: utc(fin) };
  }
  const hoy = new Date();
  const manana = new Date(hoy);
  manana.setDate(hoy.getDate() + 1);
  return { todoElDia: true, inicio: dia(hoy), fin: dia(manana) };
}

const enlaceTarea = (id: string) => `${baseWeb()}/tareas/${id}`;

export function urlGoogleCalendar(t: TareaCalendario) {
  const r = rango(t);
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: t.titulo,
    dates: `${r.inicio}/${r.fin}`,
    details: `Tarea de ProDo: ${enlaceTarea(t.id)}`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** Escapa texto para iCalendar (RFC 5545). */
function esc(t: string) {
  return t
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

export function textoIcs(t: TareaCalendario) {
  const r = rango(t);
  const fechas = r.todoElDia
    ? [`DTSTART;VALUE=DATE:${r.inicio}`, `DTEND;VALUE=DATE:${r.fin}`]
    : [`DTSTART:${r.inicio}`, `DTEND:${r.fin}`];
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ProDo//Tareas//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${t.id}@prodo`,
    `DTSTAMP:${utc(new Date())}`,
    ...fechas,
    `SUMMARY:${esc(t.titulo)}`,
    `DESCRIPTION:${esc(`Tarea de ProDo: ${enlaceTarea(t.id)}`)}`,
    `URL:${enlaceTarea(t.id)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(t.titulo)}`,
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export async function abrirGoogleCalendar(t: TareaCalendario) {
  const url = urlGoogleCalendar(t);
  if (esNativo()) return Browser.open({ url });
  window.open(url, "_blank", "noopener");
}

/** En la web descarga el .ics (el sistema lo abre con su calendario); en el APK abre "Compartir". */
export async function descargarIcs(t: TareaCalendario) {
  const contenido = textoIcs(t);
  const nombre = `${
    t.titulo
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .trim()
      .slice(0, 40) || "tarea"
  }.ics`;
  if (esNativo()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
      import("@capacitor/filesystem"),
      import("@capacitor/share"),
    ]);
    const { uri } = await Filesystem.writeFile({
      path: nombre,
      data: contenido,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({ title: t.titulo, files: [uri] });
    return;
  }
  const url = URL.createObjectURL(new Blob([contenido], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
