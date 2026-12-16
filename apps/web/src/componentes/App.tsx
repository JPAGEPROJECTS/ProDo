"use client";
import {
  Bell,
  CalendarDays,
  CircleAlert,
  CloudOff,
  Download,
  Inbox,
  ListChecks,
  Menu,
  RefreshCw,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { descargarActualizacion, useActualizacion } from "@/lib/actualizacion";
import { leerConfig } from "@/lib/config";
import {
  useGrupos,
  useNotificaciones,
  usePerfil,
  usePrecarga,
  useTiempoRealGeneral,
} from "@/lib/datos";
import { urlFondo } from "@/lib/fondos";
import { navegar, useRuta, type Vista } from "@/lib/ruta";
import { ProveedorSesion, useCtx, useSesion } from "@/lib/sesion";
import {
  descartarError,
  iniciarSincronizacion,
  useEnLinea,
  useEstadoSync,
} from "@/lib/sinConexion";
import { useEnlacesWidgets, useWidgets } from "@/lib/widgets";
import { useAlarmas } from "@/lib/alarmas";
import { usePushNativo } from "@/lib/pushNativo";
import { AlertaRecordatorio } from "./AlertaRecordatorio";
import { Ajustes } from "./Ajustes";
import { BarraLateral } from "./BarraLateral";
import { Chat } from "./Chat";
import { ConfigServidor } from "./ConfigServidor";
import { EditorTarea } from "./EditorTarea";
import { ListaTareas } from "./ListaTareas";
import { Login } from "./Login";
import { NuevaContrasena } from "./NuevaContrasena";
import { Notificaciones } from "./Notificaciones";
import { Logo } from "./ui";

export default function App() {
  const [configurado] = useState(() => Boolean(leerConfig()));
  if (!configurado) return <ConfigServidor />;
  return (
    <ProveedorSesion>
      <Puerta />
    </ProveedorSesion>
  );
}

function Puerta() {
  const { cargando, sesion, recuperando } = useSesion();
  if (cargando) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="animate-pulse">
          <Logo tam={44} />
        </div>
      </div>
    );
  }
  if (sesion && recuperando) return <NuevaContrasena />;
  return sesion ? <Principal /> : <Login />;
}

type Pagina = "notificaciones" | "ajustes" | null;

const NAV: { id: Vista; nombre: string; Icono: typeof Sun }[] = [
  { id: "hoy", nombre: "Hoy", Icono: Sun },
  { id: "proximas", nombre: "Próximas", Icono: CalendarDays },
  { id: "bandeja", nombre: "Bandeja", Icono: Inbox },
  { id: "todas", nombre: "Todas", Icono: ListChecks },
];

function Principal() {
  const ruta = useRuta();
  const [menu, setMenu] = useState(false);
  const [pagina, setPagina] = useState<Pagina>(null);
  const { data: notificaciones = [] } = useNotificaciones();
  const sinLeer = notificaciones.filter((n) => !n.leida).length;
  const { data: perfil } = usePerfil();
  const { data: grupos = [] } = useGrupos();
  // El fondo del grupo abierto manda; si no tiene, el general de la persona
  const grupoAbierto = ruta.grupo ? grupos.find((g) => g.id === ruta.grupo) : undefined;
  const fondo = urlFondo(grupoAbierto?.fondo) ?? urlFondo(perfil?.fondo);
  useTiempoRealGeneral();
  useSincronizacion();
  usePrecarga();
  // Widgets de Android: los mantiene al día y abre lo que se toque en ellos (solo en el APK)
  useWidgets();
  useEnlacesWidgets();
  useAlarmas();
  usePushNativo();

  // Cierra el menú lateral en el celular al navegar
  useEffect(() => setMenu(false), [ruta.vista, ruta.grupo, ruta.etiqueta]);

  function botonNav(v: (typeof NAV)[number]) {
    const activo = ruta.vista === v.id;
    return (
      <button
        onClick={() => navegar({ vista: v.id })}
        aria-current={activo ? "page" : undefined}
        className={`flex min-h-11 w-16 flex-col items-center justify-center gap-[3px] text-[10.5px] font-medium transition duration-150 ${
          activo ? "text-text" : "text-muted"
        }`}
      >
        <v.Icono size={20} strokeWidth={1.8} className={activo ? "text-accent-text" : ""} />
        {v.nombre}
      </button>
    );
  }

  return (
    <div className="fixed inset-0 flex overflow-hidden">
      {/* Barra lateral: fija en escritorio, cajón en el celular */}
      <div
        className={`fixed inset-0 z-30 bg-[var(--scrim)] lg:hidden ${menu ? "animar-aparecer" : "hidden"}`}
        onClick={() => setMenu(false)}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[316px] max-w-[86vw] transform border-r border-line bg-drawer transition-transform duration-200 lg:static lg:w-[292px] lg:translate-x-0 ${
          menu ? "translate-x-0" : "-translate-x-full"
        }`}
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <BarraLateral onAjustes={() => setPagina("ajustes")} />
      </aside>

      <main className="relative isolate flex min-w-0 flex-1 flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        {fondo && (
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url("${fondo}")` }} />
            {/* Velo con el color de la app para que el texto se lea en claro y en oscuro */}
            <div className="velo-fondo absolute inset-0" />
          </div>
        )}
        <header className="flex h-[58px] shrink-0 items-center justify-between px-4 pt-1.5">
          <button className="boton-icono lg:invisible" aria-label="Menú" onClick={() => setMenu(true)}>
            <Menu size={20} strokeWidth={1.8} />
          </button>
          <IndicadorConexion />
          <div className="flex gap-1">
            <button
              className="boton-icono hidden lg:inline-grid"
              aria-label="Asistente"
              title="Asistente (Gemini)"
              onClick={() => navegar({ chat: !ruta.chat })}
            >
              <Sparkles size={20} strokeWidth={1.8} />
            </button>
            <button
              className="boton-icono"
              aria-label={`Notificaciones (${sinLeer} sin leer)`}
              onClick={() => setPagina("notificaciones")}
            >
              <Bell size={20} strokeWidth={1.8} />
              {sinLeer > 0 && (
                <span className="absolute top-[11px] right-[11px] h-[7px] w-[7px] rounded-full bg-accent shadow-[0_0_0_2px_var(--bg)]" />
              )}
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <section
            className={`min-w-0 flex-1 overflow-y-auto pb-32 lg:pb-10 ${ruta.tarea ? "hidden lg:block" : ""}`}
          >
            <AvisoActualizacion />
            <ListaTareas ruta={ruta} />
          </section>
          {ruta.tarea && (
            <section className="fixed inset-0 z-20 flex flex-col overflow-y-auto bg-bg lg:static lg:z-auto lg:w-[min(560px,55%)] lg:border-l lg:border-line">
              <EditorTarea key={ruta.tarea} id={ruta.tarea} />
            </section>
          )}
        </div>

        {/* Barra inferior (celular) */}
        {!ruta.tarea && (
          <>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-bg from-60% to-transparent lg:hidden" />
            <nav
              className="absolute inset-x-3.5 z-10 flex h-[62px] items-center justify-around rounded-[22px] border border-line-2 bg-[var(--nav)] px-1.5 backdrop-blur-md lg:hidden"
              style={{ bottom: "max(16px, env(safe-area-inset-bottom))" }}
              aria-label="Vistas"
            >
              {botonNav(NAV[0])}
              {botonNav(NAV[1])}
              <button
                className="grid h-12 w-12 place-items-center rounded-2xl bg-accent text-accent-ink shadow-[0_6px_20px_color-mix(in_srgb,var(--accent)_25%,transparent)] transition duration-150 active:scale-95"
                aria-label="Asistente"
                onClick={() => navegar({ chat: true })}
              >
                <Sparkles size={22} strokeWidth={2} />
              </button>
              {botonNav(NAV[2])}
              {botonNav(NAV[3])}
            </nav>
          </>
        )}
      </main>

      {ruta.chat && <Chat />}
      {pagina === "notificaciones" && <Notificaciones onCerrar={() => setPagina(null)} />}
      {pagina === "ajustes" && <Ajustes onCerrar={() => setPagina(null)} />}
      <AlertaRecordatorio />
    </div>
  );
}

/** Solo en el APK: aviso discreto cuando hay una versión publicada más nueva. */
function AvisoActualizacion() {
  const { hayNueva, publicada } = useActualizacion();
  const [cerrado, setCerrado] = useState(false);
  if (!hayNueva || cerrado) return null;
  return (
    <div className="animar-aparecer mx-4 mt-2 flex items-center gap-1 rounded-[14px] border border-accent-line bg-accent-soft pl-3.5">
      <button
        className="flex min-h-[52px] flex-1 items-center gap-3 text-left"
        onClick={descargarActualizacion}
        aria-label={`Descargar la nueva versión ${publicada ?? ""}`}
      >
        <Download size={18} strokeWidth={2} className="shrink-0 text-accent-text" />
        <span className="flex flex-col">
          <span className="text-sm font-semibold text-text">Hay una nueva versión de ProDo</span>
          <span className="text-xs text-text-2">Toca para descargarla e instalarla</span>
        </span>
      </button>
      <button className="boton-icono shrink-0" aria-label="Ocultar aviso" onClick={() => setCerrado(true)}>
        <X size={18} strokeWidth={2} />
      </button>
    </div>
  );
}

/** Envía los cambios hechos sin conexión cuando vuelve la red. */
function useSincronizacion() {
  const ctx = useCtx();
  const qc = useQueryClient();
  const ref = useRef(ctx);
  useEffect(() => {
    ref.current = ctx;
  });
  const uid = ctx.usuarioId;
  useEffect(() => {
    if (!uid) return;
    return iniciarSincronizacion(() => ref.current, qc);
  }, [uid, qc]);
}

/** Estado de la conexión en la cabecera: solo aparece si hay algo que contar. */
function IndicadorConexion() {
  const enLinea = useEnLinea();
  const { pendientes, sincronizando, error } = useEstadoSync();
  const n = pendientes > 0 ? ` · ${pendientes} por sincronizar` : "";
  if (error)
    return (
      <button
        className="chip animar-aparecer h-8 max-w-[62%] !bg-overdue-soft !text-overdue"
        onClick={descartarError}
        title="Ocultar"
        role="status"
      >
        <CircleAlert size={14} strokeWidth={2} className="shrink-0" />
        <span className="truncate">{error}</span>
      </button>
    );
  if (!enLinea)
    return (
      <span className="chip animar-aparecer h-8 max-w-[62%]" role="status">
        <CloudOff size={14} strokeWidth={2} className="shrink-0" />
        <span className="truncate">Sin conexión{n}</span>
      </span>
    );
  if (pendientes > 0 || sincronizando)
    return (
      <span className="chip animar-aparecer h-8 max-w-[62%]" role="status">
        <RefreshCw size={14} strokeWidth={2} className="shrink-0 motion-safe:animate-spin" />
        <span className="truncate">Sincronizando{pendientes ? ` ${pendientes}` : ""}</span>
      </span>
    );
  return null;
}
