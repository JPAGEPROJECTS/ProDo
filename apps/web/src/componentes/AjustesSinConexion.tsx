"use client";
// Ajustes → Sin conexión: estado de la sincronización, cola de cambios pendientes y con error,
// descargar todo para usar la app sin red y cuánto ocupa lo guardado en el equipo.
import { useQueryClient } from "@tanstack/react-query";
import {
  CircleAlert,
  Cloud,
  CloudDownload,
  CloudOff,
  HardDrive,
  History,
  ListChecks,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { formatearBytes, guardarAppSinConexion, hayServiceWorker, medirCache } from "@/lib/cacheApp";
import { precargarAhora } from "@/lib/datos";
import { esNativo } from "@/lib/plataforma";
import { useCtx } from "@/lib/sesion";
import {
  descartarPendiente,
  descartarTodos,
  describirPendiente,
  reintentarAhora,
  reintentarFallido,
  useEnLinea,
  useEstadoSync,
  type Pendiente,
} from "@/lib/sinConexion";
import { tomarSeccionSinConexion } from "./EstadoConexion";

const fechaHora = new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" });
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function leerUltimaDescarga() {
  if (typeof window === "undefined") return null;
  const n = Number(localStorage.getItem("prodo-ultima-precarga"));
  return n > 0 ? n : null;
}

type TipoFila = (p: { icono: ReactNode; texto: string; children?: ReactNode; onClick?: () => void }) => ReactNode;
type TipoSeccion = (p: { titulo?: string; children: ReactNode }) => ReactNode;

export function AjustesSinConexion({ Seccion, Fila }: { Seccion: TipoSeccion; Fila: TipoFila }) {
  const qc = useQueryClient();
  const ctx = useCtx();
  const enLinea = useEnLinea();
  const { cola, conError, sincronizando, ultimaSync } = useEstadoSync();
  const ancla = useRef<HTMLDivElement>(null);

  const [descargando, setDescargando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null);
  const [ultimaDescarga, setUltimaDescarga] = useState(leerUltimaDescarga);
  const [tamano, setTamano] = useState<number | null | "midiendo">("midiendo");

  const medir = useCallback(async () => {
    setTamano("midiendo");
    try {
      const m = await medirCache();
      setTamano(m.datos + (m.archivos ?? 0));
    } catch {
      setTamano(null);
    }
  }, []);

  useEffect(() => {
    // Viene de la píldora de la cabecera: lleva la vista a esta sección
    if (tomarSeccionSinConexion()) ancla.current?.scrollIntoView({ block: "start" });
    const t = setTimeout(() => void medir(), 0);
    return () => clearTimeout(t);
  }, [medir]);

  async function descargarTodo() {
    if (descargando) return;
    if (!enLinea) {
      setAviso({ texto: "Necesitas conexión para descargar.", error: true });
      return;
    }
    setDescargando(true);
    setAviso(null);
    try {
      const [datosOk, app] = await Promise.all([precargarAhora(), guardarAppSinConexion()]);
      setUltimaDescarga(leerUltimaDescarga());
      if (!datosOk) setAviso({ texto: "No se pudieron descargar todos los datos. Inténtalo de nuevo.", error: true });
      else if (!esNativo() && !app.ok && !hayServiceWorker())
        setAviso({ texto: "Datos listos. Recarga la página una vez para que la app también abra sin red." });
      else setAviso({ texto: "Listo: tus listas, tareas y la app quedaron guardadas en este dispositivo." });
    } catch {
      setAviso({ texto: "No se pudo completar la descarga.", error: true });
    } finally {
      setDescargando(false);
      void medir();
    }
  }

  function descartar(p: Pendiente, conError: boolean) {
    const { accion, sobre } = describirPendiente(p, qc);
    const que = `"${accion}${sobre ? `: ${sobre}` : ""}"`;
    const texto = conError
      ? `¿Descartar ${que}? No se aplicará.`
      : `¿Descartar ${que}? Se perderá lo que hiciste sin conexión en este cambio.`;
    if (!confirm(texto)) return;
    if (!descartarPendiente(p.id, qc)) setAviso({ texto: "Ese cambio se está enviando ahora mismo.", error: true });
  }

  function descartarCola() {
    if (!confirm(`¿Descartar ${plural(cola.length, "cambio pendiente", "cambios pendientes")}? Se perderá lo que hiciste sin conexión.`))
      return;
    if (!descartarTodos(qc)) setAviso({ texto: "Espera a que termine de sincronizar.", error: true });
  }

  function descartarErrores() {
    if (!confirm(`¿Descartar ${plural(conError.length, "cambio con error", "cambios con error")}?`)) return;
    descartarTodos(qc, "errores");
  }

  const tamanoTexto =
    tamano === "midiendo" ? null : tamano === null ? "No disponible" : formatearBytes(tamano);

  return (
    <div ref={ancla} id="sin-conexion" className="scroll-mt-4">
      <Seccion titulo="Sin conexión">
        <Fila
          icono={enLinea ? <Cloud size={16} strokeWidth={2} /> : <CloudOff size={16} strokeWidth={2} />}
          texto="Conexión"
        >
          <span className={`text-sm ${enLinea ? "text-muted" : "font-medium text-overdue"}`}>
            {enLinea ? "En línea" : "Sin conexión"}
          </span>
        </Fila>
        <Fila icono={<History size={16} strokeWidth={2} />} texto="Última sincronización">
          <span className="text-sm text-muted tabular-nums">
            {sincronizando ? "Ahora…" : ultimaSync ? fechaHora.format(ultimaSync) : "Todo al día"}
          </span>
        </Fila>
        <Fila
          icono={<RefreshCw size={16} strokeWidth={2} className={sincronizando ? "motion-safe:animate-spin" : ""} />}
          texto="Sincronizar ahora"
          onClick={
            enLinea && cola.length > 0 && !sincronizando ? () => void reintentarAhora(ctx, qc) : undefined
          }
        >
          <span className="text-sm text-muted tabular-nums">
            {cola.length > 0 ? plural(cola.length, "pendiente", "pendientes") : "Nada pendiente"}
          </span>
        </Fila>
        <Fila
          icono={
            descargando ? (
              <LoaderCircle size={16} strokeWidth={2} className="motion-safe:animate-spin" />
            ) : (
              <CloudDownload size={16} strokeWidth={2} />
            )
          }
          texto={descargando ? "Descargando…" : "Descargar todo para usar sin conexión"}
          onClick={descargarTodo}
        >
          {ultimaDescarga && !descargando && (
            <span className="hidden text-sm text-muted tabular-nums sm:inline">{fechaHora.format(ultimaDescarga)}</span>
          )}
        </Fila>
        <Fila icono={<HardDrive size={16} strokeWidth={2} />} texto="Espacio usado en este dispositivo">
          {tamanoTexto ? (
            <span className="text-sm text-muted tabular-nums">{tamanoTexto}</span>
          ) : (
            <span className="h-4 w-14 animate-pulse rounded-md bg-surface-2" aria-label="Midiendo" />
          )}
        </Fila>
      </Seccion>
      <p className="-mt-2 mb-4 px-5 text-xs text-muted" aria-live="polite">
        {aviso ? (
          <span className={aviso.error ? "text-overdue" : "text-text-2"}>{aviso.texto}</span>
        ) : (
          <>
            Sin red puedes ver y editar todo lo descargado; los cambios se envían solos al volver la conexión.
            {ultimaDescarga ? ` Última descarga: ${fechaHora.format(ultimaDescarga)}.` : ""}
          </>
        )}
      </p>

      {conError.length > 0 && (
        <Seccion titulo={`No se pudieron aplicar (${conError.length})`}>
          <ul>
            {conError.map((p) => (
              <ItemCambio
                key={p.id}
                p={p}
                onDescartar={() => descartar(p, true)}
                onReintentar={enLinea ? () => void reintentarFallido(p.id, ctx, qc) : undefined}
              />
            ))}
          </ul>
          <button
            className="flex min-h-11 w-full items-center justify-center gap-2 border-t border-line text-sm font-medium text-danger transition duration-150 hover:bg-surface-2"
            onClick={descartarErrores}
          >
            <Trash2 size={16} strokeWidth={2} />
            Descartar todos
          </button>
        </Seccion>
      )}

      <Seccion titulo={`Cambios pendientes${cola.length ? ` (${cola.length})` : ""}`}>
        {cola.length === 0 ? (
          <div className="flex items-center gap-3 px-3.5 py-4">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-text-2">
              <ListChecks size={16} strokeWidth={2} />
            </span>
            <p className="text-sm text-text-2">
              No hay cambios esperando. Lo que hagas sin conexión aparecerá aquí hasta que se envíe.
            </p>
          </div>
        ) : (
          <>
            <ul>
              {cola.map((p, i) => (
                <ItemCambio
                  key={p.id}
                  p={p}
                  enviando={sincronizando && i === 0}
                  onDescartar={() => descartar(p, false)}
                />
              ))}
            </ul>
            <button
              className="flex min-h-11 w-full items-center justify-center gap-2 border-t border-line text-sm font-medium text-danger transition duration-150 hover:bg-surface-2 disabled:opacity-50"
              onClick={descartarCola}
              disabled={sincronizando}
            >
              <Trash2 size={16} strokeWidth={2} />
              Descartar todos
            </button>
          </>
        )}
      </Seccion>
    </div>
  );
}

function ItemCambio({
  p,
  enviando,
  onDescartar,
  onReintentar,
}: {
  p: Pendiente;
  enviando?: boolean;
  onDescartar: () => void;
  onReintentar?: () => void;
}) {
  const qc = useQueryClient();
  const { accion, sobre } = describirPendiente(p, qc);
  return (
    <li className="flex items-start gap-2 border-t border-line py-2 pr-1.5 pl-3.5 first:border-t-0">
      <div className="min-w-0 flex-1 py-1">
        <p className="text-[15px] text-text">
          {accion}
          {sobre && <span className="text-text-2">: {sobre}</span>}
        </p>
        <p className="mt-0.5 text-xs text-muted tabular-nums">
          {enviando ? "Enviando…" : fechaHora.format(p.fallo ?? p.creado)}
          {!p.error && (p.intentos ?? 0) > 0 && ` · ${plural(p.intentos!, "intento", "intentos")}`}
        </p>
        {p.error && (
          <p className="mt-1 flex items-start gap-1.5 text-xs text-overdue">
            <CircleAlert size={14} strokeWidth={2} className="mt-px shrink-0" />
            <span className="break-words">{p.error}</span>
          </p>
        )}
      </div>
      {onReintentar && (
        <button className="boton-icono" aria-label={`Reintentar: ${accion}`} title="Reintentar" onClick={onReintentar}>
          <RotateCcw size={18} strokeWidth={1.8} />
        </button>
      )}
      <button
        className="boton-icono disabled:opacity-40"
        aria-label={`Descartar: ${accion}`}
        title="Descartar"
        onClick={onDescartar}
        disabled={enviando}
      >
        <Trash2 size={18} strokeWidth={1.8} />
      </button>
    </li>
  );
}
