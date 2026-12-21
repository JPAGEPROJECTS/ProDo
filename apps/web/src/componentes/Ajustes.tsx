"use client";
import { guardarSuscripcionPush, type Perfil } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  BellRing,
  Check,
  ChevronRight,
  Cpu,
  Download,
  Globe,
  KeyRound,
  LayoutTemplate,
  Lightbulb,
  LogOut,
  Monitor,
  Moon,
  Server,
  Share2,
  Sun,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  descargarActualizacion,
  formatearVersion,
  useActualizacion,
  VERSION_APP,
} from "@/lib/actualizacion";
import { guardarConfig, leerConfig } from "@/lib/config";
import { claves, useAccion, usePerfil, usePlantillas } from "@/lib/datos";
import { esNativo } from "@/lib/plataforma";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { ACENTOS, aplicarAcento, leerAcento, type Acento } from "@/lib/acento";
import { aplicarTema, leerTema, type Tema } from "@/lib/tema";
import { AjustesDatos } from "./AjustesDatos";
import { AjustesPerfil } from "./AjustesPerfil";
import { AjustesRecordatorios } from "./AjustesRecordatorios";
import { CampoContrasena, LARGO_MINIMO, traducirError } from "./Login";
import { Recomendaciones } from "./Recomendaciones";
import { SelectorFondo } from "./SelectorFondo";
import { CabeceraPagina, Interruptor } from "./ui";

const ZONAS = [
  "America/Panama",
  "America/Bogota",
  "America/Lima",
  "America/Mexico_City",
  "America/Guatemala",
  "America/Costa_Rica",
  "America/Caracas",
  "America/Santo_Domingo",
  "America/Puerto_Rico",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "America/Santiago",
  "America/Argentina/Buenos_Aires",
  "America/Sao_Paulo",
  "America/Montevideo",
  "America/Asuncion",
  "America/La_Paz",
  "America/Guayaquil",
  "Europe/Madrid",
  "UTC",
];

const CIUDAD: Record<string, string> = {
  Panama: "Panamá",
  Bogota: "Bogotá",
  "Mexico City": "Ciudad de México",
  "Costa Rica": "Costa Rica",
  "Santo Domingo": "Santo Domingo",
  "Puerto Rico": "Puerto Rico",
  "New York": "Nueva York",
  "Los Angeles": "Los Ángeles",
  "Buenos Aires": "Buenos Aires",
  "Sao Paulo": "São Paulo",
  Asuncion: "Asunción",
};

/** "America/Panama" → "Panamá (UTC−5)" */
function nombreZona(z: string) {
  const base = z.split("/").pop()!.replace(/_/g, " ");
  const ciudad = CIUDAD[base] ?? base;
  try {
    const desfase = new Intl.DateTimeFormat("es", { timeZone: z, timeZoneName: "shortOffset" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value;
    return `${ciudad} (${(desfase ?? "").replace("GMT", "UTC").replace("-", "−") || "UTC"})`;
  } catch {
    return ciudad;
  }
}

function base64AUint8(b64: string) {
  const relleno = "=".repeat((4 - (b64.length % 4)) % 4);
  const crudo = atob((b64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...crudo].map((c) => c.charCodeAt(0)));
}

function Fila({
  icono,
  texto,
  children,
  peligro,
  onClick,
}: {
  icono: ReactNode;
  texto: string;
  children?: ReactNode;
  peligro?: boolean;
  onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      onClick={onClick}
      className={`relative flex min-h-[54px] w-full items-center gap-3 border-t border-line px-3.5 text-left first:border-t-0 ${
        onClick ? "transition hover:bg-surface-2" : ""
      } ${peligro ? "text-danger" : ""}`}
    >
      <span
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-[10px] ${
          peligro
            ? "bg-[color-mix(in_srgb,var(--danger)_12%,transparent)]"
            : "bg-surface-2 text-text-2"
        }`}
      >
        {icono}
      </span>
      <span className="flex-1 text-[15px]">{texto}</span>
      {children}
    </Comp>
  );
}

function FilaActualizar() {
  const { hayNueva } = useActualizacion();
  return (
    <Seccion titulo="Aplicación">
      <Fila
        icono={<Download size={16} strokeWidth={2} />}
        texto={hayNueva ? "Descargar nueva versión" : "Descargar última versión"}
        onClick={descargarActualizacion}
      >
        {hayNueva ? (
          <span className="chip !bg-accent-soft !text-accent-text">Nueva</span>
        ) : (
          <span className="text-sm text-muted">Al día</span>
        )}
        <ChevronRight size={16} strokeWidth={2} className="text-muted" />
      </Fila>
    </Seccion>
  );
}

function Seccion({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <section className="mx-4 mb-[18px]">
      {titulo && <h2 className="etiqueta-seccion mb-2.5 pl-1">{titulo}</h2>}
      <div className="overflow-hidden rounded-[20px] border border-line bg-surface">{children}</div>
    </section>
  );
}

/** Cambiar la contraseña desde adentro de la app (necesita conexión). */
function CambiarContrasena() {
  const [abierto, setAbierto] = useState(false);
  const [contrasena, setContrasena] = useState("");
  const [repetida, setRepetida] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  function alternar() {
    setAbierto((v) => !v);
    setError(null);
    setListo(false);
    setContrasena("");
    setRepetida("");
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (contrasena.length < LARGO_MINIMO) {
      return setError(`La contraseña debe tener al menos ${LARGO_MINIMO} caracteres.`);
    }
    if (contrasena !== repetida) return setError("Las contraseñas no coinciden.");
    setOcupado(true);
    const { error } = await supabase().auth.updateUser({ password: contrasena });
    setOcupado(false);
    if (error) return setError(traducirError(error.message));
    setListo(true);
    setAbierto(false);
    setContrasena("");
    setRepetida("");
  }

  return (
    <Seccion titulo="Cuenta">
      <Fila icono={<KeyRound size={16} strokeWidth={2} />} texto="Cambiar contraseña" onClick={alternar}>
        {listo && <span className="text-sm text-muted">Guardada</span>}
        <ChevronRight
          size={16}
          strokeWidth={2}
          className={`text-muted transition-transform duration-150 ${abierto ? "rotate-90" : ""}`}
        />
      </Fila>
      {abierto && (
        <form onSubmit={guardar} className="flex flex-col gap-3 border-t border-line px-3.5 py-3.5">
          <CampoContrasena valor={contrasena} cambiar={setContrasena} nueva etiqueta="Contraseña nueva" />
          <CampoContrasena valor={repetida} cambiar={setRepetida} nueva etiqueta="Repite la contraseña" />
          {error && <p className="text-sm text-danger" role="alert">{error}</p>}
          <button className="boton-primario h-[48px]" disabled={ocupado}>
            {ocupado ? "Guardando…" : "Guardar contraseña"}
          </button>
        </form>
      )}
    </Seccion>
  );
}

/** Plantillas de tareas: se crean desde una tarea (Detalles → Guardar como plantilla). */
function SeccionPlantillas() {
  const { data: plantillas = [], isLoading } = usePlantillas();
  const accion = useAccion();
  const qc = useQueryClient();
  if (isLoading) return null;
  return (
    <Seccion titulo="Plantillas">
      {plantillas.length === 0 && (
        <div className="flex min-h-[54px] items-center gap-3 px-3.5 py-3 text-sm text-muted">
          <LayoutTemplate size={16} strokeWidth={2} className="shrink-0" />
          Abre una tarea, ve a Detalles y toca “Guardar como plantilla”.
        </div>
      )}
      {plantillas.map((p) => (
        <Fila key={p.id} icono={<LayoutTemplate size={16} strokeWidth={2} />} texto={p.nombre}>
          <button
            className="grid h-11 w-11 place-items-center rounded-[10px] text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-danger"
            aria-label={`Borrar plantilla ${p.nombre}`}
            onClick={async () => {
              if (!confirm(`¿Borrar la plantilla "${p.nombre}"? Las tareas creadas con ella no cambian.`)) return;
              try {
                await accion("borrar_plantilla", { id: p.id });
              } catch (e) {
                alert((e as Error).message);
              }
              qc.invalidateQueries({ queryKey: claves.plantillas });
            }}
          >
            <Trash2 size={16} strokeWidth={2} />
          </button>
        </Fila>
      ))}
    </Seccion>
  );
}

export function Ajustes({ onCerrar }: { onCerrar: () => void }) {
  const { sesion } = useSesion();
  const { data: perfil } = usePerfil();
  const qc = useQueryClient();
  const accion = useAccion();
  const [estadoPush, setEstadoPush] = useState<string | null>(null);
  const [recomendaciones, setRecomendaciones] = useState(false);
  const [tema, setTema] = useState<Tema>(() => leerTema());
  const [acento, setAcento] = useState<Acento>(() => leerAcento());
  const uid = sesion!.user.id;
  const correo = sesion?.user.email ?? "";
  const servidor = (() => {
    const c = leerConfig();
    try {
      return new URL(c?.apiUrl || location.origin).host;
    } catch {
      return "—";
    }
  })();

  useEffect(() => {
    // Con Recomendaciones abierta, Escape cierra solo esa página
    if (recomendaciones) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onCerrar, recomendaciones]);

  async function guardar(cambios: Partial<Perfil>) {
    qc.setQueryData<Perfil | null>(claves.perfil, (p) => (p ? { ...p, ...cambios } : p));
    try {
      await accion("actualizar_perfil", { cambios });
    } catch (e) {
      alert((e as Error).message);
    }
    qc.invalidateQueries({ queryKey: claves.perfil });
  }

  // Basado en sw-notificaciones.js: pide permiso, se suscribe y guarda el dispositivo
  async function activarNotificaciones() {
    try {
      const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC;
      if (!vapid) return setEstadoPush("Falta configurar NEXT_PUBLIC_VAPID_PUBLIC.");
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        return setEstadoPush(
          "Este navegador no permite notificaciones push. En iPhone, primero agrega la app a la pantalla de inicio.",
        );
      }
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") return setEstadoPush("No diste permiso para notificaciones.");
      const registro = await navigator.serviceWorker.ready;
      const sub = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64AUint8(vapid),
      });
      const { endpoint, keys } = sub.toJSON();
      await guardarSuscripcionPush(supabase(), uid, {
        endpoint: endpoint!,
        p256dh: keys!.p256dh,
        auth: keys!.auth,
      });
      setEstadoPush("Listo: este dispositivo recibirá notificaciones.");
    } catch (e) {
      setEstadoPush("No se pudo activar: " + (e as Error).message);
    }
  }

  function cambiarAcento(a: Acento) {
    setAcento(a);
    aplicarAcento(a);
  }

  function cambiarTema(t: Tema) {
    setTema(t);
    aplicarTema(t);
  }

  const zona = perfil?.zona_horaria ?? "America/Panama";
  const zonas = ZONAS.includes(zona) ? ZONAS : [zona, ...ZONAS];

  return (
    <div
      className="animar-aparecer fixed inset-0 z-50 overflow-y-auto bg-bg"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Ajustes"
    >
      <div className="mx-auto max-w-xl pb-10">
        <CabeceraPagina titulo="Ajustes" onAtras={onCerrar} />

        <Seccion>
          <AjustesPerfil uid={uid} correo={correo} perfil={perfil} />
        </Seccion>

        <Seccion>
          <Fila
            icono={<Lightbulb size={16} strokeWidth={2} />}
            texto="Recomendaciones"
            onClick={() => setRecomendaciones(true)}
          >
            <span className="text-sm text-muted">Ideas para ProDo</span>
            <ChevronRight size={16} strokeWidth={2} className="text-muted" />
          </Fila>
        </Seccion>
        {recomendaciones && <Recomendaciones onCerrar={() => setRecomendaciones(false)} />}

        <CambiarContrasena />

        <Seccion titulo="General">
          <Fila icono={<Globe size={16} strokeWidth={2} />} texto="Zona horaria">
            <span className="flex items-center gap-1 text-sm text-muted">
              {nombreZona(zona)}
              <ChevronRight size={14} strokeWidth={2} />
            </span>
            <select
              className="absolute inset-0 cursor-pointer opacity-0"
              value={zona}
              onChange={(e) => guardar({ zona_horaria: e.target.value })}
              aria-label="Zona horaria"
            >
              {zonas.map((z) => (
                <option key={z} value={z}>
                  {nombreZona(z)}
                </option>
              ))}
            </select>
          </Fila>
          <div
            className="grid grid-cols-3 gap-2 border-t border-line px-3.5 py-3"
            role="radiogroup"
            aria-label="Tema"
          >
            {(
              [
                ["oscuro", "Oscuro", Moon],
                ["claro", "Claro", Sun],
                ["sistema", "Sistema", Monitor],
              ] as const
            ).map(([t, texto, Icono]) => (
              <button
                key={t}
                role="radio"
                aria-checked={tema === t}
                onClick={() => cambiarTema(t)}
                className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 pt-2.5 pb-[9px] text-[12.5px] transition duration-150 ${
                  tema === t
                    ? "border-accent bg-accent-soft text-text"
                    : "border-line-2 text-text-2 hover:bg-surface-2"
                }`}
              >
                <Icono
                  size={20}
                  strokeWidth={1.8}
                  className={tema === t ? "text-accent-text" : ""}
                />
                {texto}
              </button>
            ))}
          </div>
          <div className="border-t border-line px-3.5 pt-3 pb-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[15px]">Color de la app</span>
              <span className="text-sm text-muted">{ACENTOS.find((a) => a.id === acento)?.nombre}</span>
            </div>
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Color de la app">
              {ACENTOS.map((a) => (
                <button
                  key={a.id}
                  role="radio"
                  aria-checked={acento === a.id}
                  aria-label={a.nombre}
                  title={a.nombre}
                  onClick={() => cambiarAcento(a.id)}
                  className="grid h-11 w-11 place-items-center rounded-full transition duration-150 focus-visible:outline-2 focus-visible:outline-accent-text"
                >
                  <span
                    className={`grid h-8 w-8 place-items-center rounded-full border transition duration-150 ${
                      acento === a.id
                        ? "border-transparent shadow-[0_0_0_2px_var(--bg),0_0_0_4px_var(--text)]"
                        : "border-line-2"
                    }`}
                    style={{ background: a.muestra }}
                  >
                    {acento === a.id && <Check size={16} strokeWidth={2.6} className="text-[#0b0b0d]" />}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </Seccion>

        <section className="mx-4 mb-[18px]">
          <h2 className="etiqueta-seccion mb-2.5 pl-1">Fondo</h2>
          <div className="rounded-[20px] border border-line bg-surface p-3.5">
            <SelectorFondo valor={perfil?.fondo ?? null} onCambio={(fondo) => guardar({ fondo })} />
            <p className="mt-2 text-xs text-muted">
              Se ve en todos tus dispositivos. Cada grupo puede tener el suyo (Editar grupo).
            </p>
          </div>
        </section>

        <SeccionPlantillas />

        <AjustesDatos uid={uid} Seccion={Seccion} Fila={Fila} />

        <AjustesRecordatorios perfil={perfil} guardar={guardar} />

        <Seccion titulo="Avisarme cuando…">
          {(
            [
              ["notif_compartidos", "Me compartan algo o completen una compartida", Share2],
              ["notif_asignaciones", "Me asignen una tarea", UserCheck],
              ["notif_recordatorios", "Llegue un recordatorio", Bell],
            ] as const
          ).map(([k, texto, Icono]) => (
            <Fila key={k} icono={<Icono size={16} strokeWidth={2} />} texto={texto}>
              <Interruptor
                activo={perfil?.[k] ?? true}
                onCambio={(v) => guardar({ [k]: v })}
                etiqueta={texto}
              />
            </Fila>
          ))}
          {!esNativo() && (
            <Fila
              icono={<BellRing size={16} strokeWidth={2} />}
              texto="Activar en este dispositivo"
              onClick={activarNotificaciones}
            >
              <ChevronRight size={16} strokeWidth={2} className="text-muted" />
            </Fila>
          )}
        </Seccion>
        {estadoPush && <p className="-mt-2 mb-4 px-5 text-sm text-text-2">{estadoPush}</p>}

        {esNativo() && <FilaActualizar />}

        <Seccion titulo="Avanzado">
          <Fila icono={<Cpu size={16} strokeWidth={2} />} texto="Modelo del asistente">
            <span className="text-sm text-muted">Gemini</span>
          </Fila>
          <Fila
            icono={<Server size={16} strokeWidth={2} />}
            texto="Servidor"
            onClick={
              esNativo()
                ? async () => {
                    if (!confirm("¿Cerrar sesión y conectar con otro servidor?")) return;
                    await supabase().auth.signOut();
                    guardarConfig(null);
                    location.reload();
                  }
                : undefined
            }
          >
            <span className="flex items-center gap-1 text-sm text-muted">
              {servidor}
              {esNativo() && <ChevronRight size={14} strokeWidth={2} />}
            </span>
          </Fila>
          <Fila
            icono={<LogOut size={16} strokeWidth={2} />}
            texto="Cerrar sesión"
            peligro
            onClick={() => supabase().auth.signOut()}
          />
        </Seccion>
        <p className="mt-1 text-center text-xs text-muted tabular-nums">
          ProDo v1.0{VERSION_APP && ` · versión ${formatearVersion(VERSION_APP)}`}
        </p>
      </div>
    </div>
  );
}
