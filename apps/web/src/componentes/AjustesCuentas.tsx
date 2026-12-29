"use client";
// Ajustes → Cuentas vinculadas: mi alias, códigos de un solo uso, quién actúa en qué cuenta y
// la actividad que otros hicieron en la mía. Todo necesita conexión (lib/cuentas.ts).
import {
  Check,
  CircleAlert,
  Copy,
  History,
  KeyRound,
  Link2,
  LoaderCircle,
  Pencil,
  RotateCw,
  Unlink,
  UserRound,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  aceptarCodigo,
  agruparCodigo,
  crearCodigo,
  desvincular,
  faltaMigracion,
  LARGO_ALIAS,
  LARGO_CODIGO,
  limpiarCodigo,
  mensajeError,
  ponerAlias,
  renombrarCuenta,
  useActividad,
  useMiAlias,
  useRefrescarCuentas,
  useVinculos,
  verCodigo,
  type SolicitanteCodigo,
  type Vinculo,
} from "@/lib/cuentas";
import { AvatarPersona } from "./ui";

const VIDA_CODIGO = 10 * 60_000;
const PERMISOS = "leer, crear, editar, completar, borrar y compartir en tu cuenta";

const nombreDe = (p: SolicitanteCodigo) => p.nombre || (p.usuario ? `@${p.usuario}` : p.correo) || "Alguien";

const fecha = new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" });

function nombreHerramienta(h: string) {
  const t = h.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function ErrorTexto({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl bg-overdue-soft px-3 py-2 text-sm text-overdue [overflow-wrap:anywhere]" role="alert">
      {children}
    </p>
  );
}

function Listo({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 rounded-xl bg-accent-soft px-3 py-2.5 text-sm text-accent-text" role="status">
      <Check size={16} strokeWidth={2.4} className="mt-0.5 shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}

function Fallo({ error, reintentar }: { error: unknown; reintentar: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 px-3.5 py-3.5">
      <p className="flex items-start gap-2.5 text-sm text-text-2" role="alert">
        <CircleAlert size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-danger" aria-hidden />
        {mensajeError(error)}
      </p>
      <button type="button" className="boton-suave" onClick={reintentar}>
        <RotateCw size={16} strokeWidth={2} />
        Reintentar
      </button>
    </div>
  );
}

function Cargando() {
  return (
    <div className="flex min-h-[64px] items-center gap-3 px-3.5" role="status" aria-label="Cargando">
      <div className="h-8 w-8 shrink-0 animate-pulse rounded-[10px] bg-surface-3" />
      <div className="flex-1">
        <div className="h-3.5 w-1/2 animate-pulse rounded bg-surface-3" />
        <div className="mt-2 h-3 w-1/3 animate-pulse rounded bg-surface-2" />
      </div>
    </div>
  );
}

function VacioFila({ icono, texto }: { icono: ReactNode; texto: string }) {
  return (
    <div className="flex min-h-[54px] items-center gap-3 px-3.5 py-3 text-sm text-muted">
      <span className="shrink-0" aria-hidden>
        {icono}
      </span>
      {texto}
    </div>
  );
}

/** Lo que muestra un bloque según el estado de su consulta. */
function Estado({
  consulta,
  children,
}: {
  consulta: { data: unknown; error: unknown; fetchStatus: string; refetch: () => unknown };
  children: ReactNode;
}) {
  if (consulta.data !== undefined) return children;
  if (consulta.error) return <Fallo error={consulta.error} reintentar={() => consulta.refetch()} />;
  if (consulta.fetchStatus === "paused")
    return <VacioFila icono={<CircleAlert size={16} strokeWidth={2} />} texto="Sin conexión: conéctate para ver esto." />;
  return <Cargando />;
}

/** Formulario de un solo campo para un alias (el mío o el de una cuenta a la que accedo). */
function FormAlias({
  etiqueta,
  inicial,
  guardar,
  onListo,
  restablecer,
}: {
  etiqueta: string;
  inicial: string;
  guardar: (alias: string) => Promise<unknown>;
  onListo: () => void;
  restablecer?: () => Promise<unknown>;
}) {
  const [alias, setAlias] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function ejecutar(accion: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    try {
      await accion();
      onListo();
    } catch (e) {
      setError(mensajeError(e));
      setOcupado(false);
    }
  }

  return (
    <form
      className="grid gap-3 px-3.5 py-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        const a = alias.trim();
        if (!a) return setError("Escribe un alias.");
        ejecutar(() => guardar(a));
      }}
    >
      <label className="grid gap-1">
        <span className="text-xs font-medium text-muted">{etiqueta}</span>
        <input
          className="campo min-h-11"
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
          maxLength={LARGO_ALIAS}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
        />
      </label>
      {error && <ErrorTexto>{error}</ErrorTexto>}
      <div className="flex gap-2">
        <button type="button" className="boton-suave flex-1" onClick={onListo}>
          Cancelar
        </button>
        <button className="boton-primario flex-1" disabled={ocupado}>
          {ocupado ? "Guardando…" : "Guardar"}
        </button>
      </div>
      {restablecer && (
        <button
          type="button"
          className="min-h-11 text-sm font-medium text-accent-text underline-offset-2 hover:underline disabled:opacity-50"
          disabled={ocupado}
          onClick={() => ejecutar(restablecer)}
        >
          Usar el alias que eligió esa persona
        </button>
      )}
    </form>
  );
}

function MiAlias() {
  const consulta = useMiAlias();
  const refrescar = useRefrescarCuentas();
  const [editando, setEditando] = useState(false);

  return (
    <Estado consulta={consulta}>
      {editando ? (
        <FormAlias
          etiqueta="Mi alias"
          inicial={consulta.data ?? ""}
          guardar={ponerAlias}
          onListo={() => {
            setEditando(false);
            refrescar();
          }}
        />
      ) : (
        <div className="flex min-h-[64px] items-center gap-3 py-2 pr-2 pl-3.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-text-2" aria-hidden>
            <UserRound size={16} strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted">Mi alias</div>
            <div className="truncate text-[15px] font-semibold">{consulta.data || "Sin alias"}</div>
          </div>
          <button type="button" className="boton-icono" aria-label="Editar mi alias" onClick={() => setEditando(true)}>
            <Pencil size={18} strokeWidth={1.8} />
          </button>
        </div>
      )}
    </Estado>
  );
}

interface CodigoActivo {
  codigo: string;
  vence: number;
  /** Vínculos que ya tenía al generarlo: si aparece otro, el código se usó. */
  antes: string[];
}

/** Quien va a acceder genera el código y se lo pasa a la dueña de la cuenta. */
function GenerarCodigo() {
  const [activo, setActivo] = useState<CodigoActivo | null>(null);
  const [ahora, setAhora] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const restante = activo ? Math.max(0, activo.vence - ahora) : 0;
  const { data: vinculos } = useVinculos(activo && restante > 0 ? 4000 : false);
  const nuevo = activo
    ? vinculos?.find((v) => v.direccion === "accedo" && !activo.antes.includes(v.vinculo_id))
    : undefined;

  useEffect(() => {
    if (!activo) return;
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activo]);

  async function generar() {
    setOcupado(true);
    setError(null);
    setCopiado(false);
    try {
      // La cuenta regresiva usa el reloj del equipo desde antes de pedirlo (no depende de su hora)
      const inicio = Date.now();
      const { codigo } = await crearCodigo();
      setAhora(Date.now());
      setActivo({
        codigo,
        vence: inicio + VIDA_CODIGO,
        antes: (vinculos ?? []).map((v) => v.vinculo_id),
      });
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(agruparCodigo(activo!.codigo));
      setCopiado(true);
      setError(null);
    } catch {
      setError("No se pudo copiar. Selecciona el código y cópialo a mano.");
    }
  }

  const segundos = Math.ceil(restante / 1000);
  const reloj = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;

  return (
    <div className="grid gap-3 border-t border-line px-3.5 py-3.5">
      <div>
        <h3 className="text-[15px] font-semibold">Quiero actuar en otra cuenta</h3>
        <p className="mt-0.5 text-sm text-muted">
          Genera un código y pásaselo a la persona. Ella lo ingresa desde su propia cuenta y decide si acepta.
        </p>
      </div>

      {nuevo ? (
        <Listo>Aceptaron el código: ya puedes actuar en la cuenta de {nombreDe(nuevo)}.</Listo>
      ) : (
        activo && (
          <div className="rounded-[14px] border border-dashed border-line-2 bg-surface-2 px-3.5 py-3 text-center">
            {restante > 0 ? (
              <>
                {/* Si no cabe (texto muy grande), salta de línea entre bloques y no a mitad de uno */}
                <p className="font-mono text-xl leading-snug font-semibold tracking-[0.08em] [overflow-wrap:anywhere] select-all">
                  {agruparCodigo(activo.codigo)
                    .split("-")
                    .map((bloque, i) => (
                      <span key={i}>
                        {i > 0 && (
                          <>
                            -<wbr />
                          </>
                        )}
                        <span className="whitespace-nowrap">{bloque}</span>
                      </span>
                    ))}
                </p>
                <p className="mt-1 text-sm text-text-2 tabular-nums">
                  Vence en <b>{reloj}</b> · sirve una sola vez
                </p>
                <button type="button" className="boton-suave mt-2.5 w-full !border border-line-2 !bg-surface" onClick={copiar}>
                  {copiado ? <Check size={16} strokeWidth={2.4} /> : <Copy size={16} strokeWidth={2} />}
                  {copiado ? "Copiado" : "Copiar código"}
                </button>
              </>
            ) : (
              <p className="text-sm text-text-2" role="status">
                El código venció. Genera otro.
              </p>
            )}
          </div>
        )
      )}

      {error && <ErrorTexto>{error}</ErrorTexto>}
      <button
        type="button"
        className={activo && !nuevo && restante > 0 ? "boton-suave" : "boton-primario"}
        onClick={generar}
        disabled={ocupado}
      >
        {ocupado ? (
          <LoaderCircle size={18} strokeWidth={2} className="animate-spin" />
        ) : (
          <Link2 size={18} strokeWidth={2} />
        )}
        {activo ? "Generar otro código" : "Generar código"}
      </button>
    </div>
  );
}

/** La dueña de la cuenta ingresa el código, ve quién tendrá acceso y qué podrá hacer, y acepta. */
function IngresarCodigo() {
  const refrescar = useRefrescarCuentas();
  const [codigo, setCodigo] = useState("");
  const [solicitante, setSolicitante] = useState<SolicitanteCodigo | null>(null);
  const [aceptado, setAceptado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true);
    setError(null);
    try {
      await accion();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }

  function revisar(e: React.FormEvent) {
    e.preventDefault();
    const c = limpiarCodigo(codigo);
    setAceptado(null);
    if (!c) return setError("Escribe el código que te pasaron.");
    if (c.length < LARGO_CODIGO) return setError(`El código tiene ${LARGO_CODIGO} caracteres.`);
    ejecutar(async () => setSolicitante(await verCodigo(c)));
  }

  return (
    <div className="grid gap-3 border-t border-line px-3.5 py-3.5">
      <div>
        <h3 className="text-[15px] font-semibold">Me pasaron un código</h3>
        <p className="mt-0.5 text-sm text-muted">Antes de aceptar verás quién podrá actuar en tu cuenta.</p>
      </div>

      {solicitante ? (
        <div className="grid gap-3 rounded-[14px] border border-accent-line bg-surface-2 p-3.5">
          <div className="[overflow-wrap:anywhere]">
            <p className="etiqueta-seccion">Tendrá acceso a tu cuenta</p>
            <p className="mt-1 text-lg font-semibold">{nombreDe(solicitante)}</p>
            <p className="text-sm text-text-2">
              {[solicitante.usuario && `@${solicitante.usuario}`, solicitante.correo].filter(Boolean).join(" · ")}
            </p>
          </div>
          <p className="text-sm text-text-2">
            Podrá {PERMISOS}, por medio de Claude. No verá tu contraseña y puedes desvincular cuando quieras.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="boton-suave flex-1 !border border-line-2 !bg-surface"
              onClick={() => {
                setSolicitante(null);
                setError(null);
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="boton-primario flex-1"
              disabled={ocupado}
              onClick={() =>
                ejecutar(async () => {
                  await aceptarCodigo(limpiarCodigo(codigo));
                  setAceptado(nombreDe(solicitante));
                  setSolicitante(null);
                  setCodigo("");
                  refrescar();
                })
              }
            >
              {ocupado ? "Aceptando…" : "Aceptar"}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={revisar} className="flex gap-2">
          <input
            className="campo min-h-11 flex-1 font-mono"
            value={codigo}
            onChange={(e) => setCodigo(agruparCodigo(limpiarCodigo(e.target.value)))}
            aria-label="Código de vinculación"
            placeholder="XXXX-XXXX-XXXX"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
          />
          <button className="boton-suave shrink-0" disabled={ocupado}>
            {ocupado ? "Revisando…" : "Revisar"}
          </button>
        </form>
      )}

      {aceptado && <Listo>Listo: {aceptado} ya puede actuar en tu cuenta.</Listo>}
      {error && <ErrorTexto>{error}</ErrorTexto>}
    </div>
  );
}

function FilaVinculo({ v }: { v: Vinculo }) {
  const refrescar = useRefrescarCuentas();
  const [renombrando, setRenombrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const accedo = v.direccion === "accedo";
  const nombre = nombreDe(v);
  const titulo = (accedo && v.alias) || nombre;
  const detalle = [titulo !== nombre && nombre, v.correo].filter(Boolean).join(" · ");

  async function quitar() {
    const pregunta = accedo
      ? `¿Desvincular la cuenta de ${nombre}? Dejarás de poder actuar en ella de inmediato.`
      : `¿Desvincular a ${nombre}? Dejará de poder actuar en tu cuenta de inmediato.`;
    if (!confirm(pregunta)) return;
    setOcupado(true);
    setError(null);
    try {
      await desvincular(v.vinculo_id);
      await refrescar();
    } catch (e) {
      setError(mensajeError(e));
      setOcupado(false);
    }
  }

  return (
    <li className="border-t border-line first:border-t-0">
      <div className="flex min-h-[64px] items-center gap-3 py-2 pr-2 pl-3.5">
        <AvatarPersona id={v.cuenta_id} texto={nombre} tam={32} avatar={v.avatar} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">{titulo}</div>
          {detalle && <div className="truncate text-[13px] text-muted">{detalle}</div>}
        </div>
        {accedo && (
          <button
            type="button"
            className="boton-icono"
            aria-label={`Cambiar alias de ${titulo}`}
            aria-expanded={renombrando}
            onClick={() => setRenombrando((x) => !x)}
          >
            <Pencil size={18} strokeWidth={1.8} />
          </button>
        )}
        <button
          type="button"
          className="boton-icono hover:!text-danger disabled:opacity-50"
          aria-label={`Desvincular ${titulo}`}
          title="Desvincular"
          disabled={ocupado}
          onClick={quitar}
        >
          {ocupado ? (
            <LoaderCircle size={18} strokeWidth={1.8} className="animate-spin" />
          ) : (
            <Unlink size={18} strokeWidth={1.8} />
          )}
        </button>
      </div>
      {error && (
        <div className="px-3.5 pb-3">
          <ErrorTexto>{error}</ErrorTexto>
        </div>
      )}
      {renombrando && (
        <div className="border-t border-line">
          <FormAlias
            etiqueta={`Alias para la cuenta de ${nombre}`}
            inicial={v.alias ?? ""}
            guardar={(a) => renombrarCuenta(v.vinculo_id, a)}
            restablecer={() => renombrarCuenta(v.vinculo_id, null)}
            onListo={() => {
              setRenombrando(false);
              refrescar();
            }}
          />
        </div>
      )}
    </li>
  );
}

function ListaVinculos({ direccion, vacio }: { direccion: Vinculo["direccion"]; vacio: string }) {
  const consulta = useVinculos();
  const lista = consulta.data?.filter((v) => v.direccion === direccion) ?? [];
  return (
    <Estado consulta={consulta}>
      {lista.length === 0 ? (
        <VacioFila icono={<Link2 size={16} strokeWidth={2} />} texto={vacio} />
      ) : (
        <ul>
          {lista.map((v) => (
            <FilaVinculo key={v.vinculo_id} v={v} />
          ))}
        </ul>
      )}
    </Estado>
  );
}

const ACTIVIDAD_INICIAL = 5;

function ListaActividad() {
  const consulta = useActividad();
  const [todo, setTodo] = useState(false);
  const lista = consulta.data ?? [];
  return (
    <Estado consulta={consulta}>
      {lista.length === 0 ? (
        <VacioFila
          icono={<History size={16} strokeWidth={2} />}
          texto="Aquí verás lo que otras personas hagan en tu cuenta."
        />
      ) : (
        <>
          <ul>
            {(todo ? lista : lista.slice(0, ACTIVIDAD_INICIAL)).map((a, i) => (
              <li key={`${a.en}-${i}`} className="border-t border-line px-3.5 py-2.5 first:border-t-0">
                <div className="text-sm [overflow-wrap:anywhere]">
                  <b className="font-semibold">{a.actor_nombre || "Alguien"}</b>
                  <span className="text-text-2"> · {nombreHerramienta(a.herramienta)}</span>
                </div>
                <time className="text-xs text-muted tabular-nums" dateTime={a.en}>
                  {fecha.format(new Date(a.en))}
                </time>
              </li>
            ))}
          </ul>
          {lista.length > ACTIVIDAD_INICIAL && (
            <button
              type="button"
              className="min-h-11 w-full border-t border-line text-sm font-medium text-accent-text transition hover:bg-surface-2"
              aria-expanded={todo}
              onClick={() => setTodo((x) => !x)}
            >
              {todo ? "Ver menos" : `Ver todo (${lista.length})`}
            </button>
          )}
        </>
      )}
    </Estado>
  );
}

export function AjustesCuentas({
  Seccion,
}: {
  Seccion: (p: { titulo?: string; children: ReactNode }) => ReactNode;
}) {
  // Sin la migración basta un solo aviso, no cuatro
  const alias = useMiAlias();
  if (alias.data === undefined && alias.error && faltaMigracion(alias.error)) {
    return (
      <Seccion titulo="Cuentas vinculadas">
        <Fallo error={alias.error} reintentar={() => alias.refetch()} />
      </Seccion>
    );
  }
  return (
    <>
      <Seccion titulo="Cuentas vinculadas">
        <p className="flex items-start gap-3 px-3.5 py-3 text-sm text-text-2">
          <KeyRound size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-muted" aria-hidden />
          Para pedirle a Claude que actúe en otra cuenta de ProDo desde tu misma conexión. Cada vínculo va en
          una sola dirección.
        </p>
        <div className="border-t border-line">
          <MiAlias />
        </div>
        <GenerarCodigo />
        <IngresarCodigo />
      </Seccion>
      <Seccion titulo="Puedo actuar en">
        <ListaVinculos direccion="accedo" vacio="Todavía no puedes actuar en ninguna otra cuenta." />
      </Seccion>
      <Seccion titulo="Pueden actuar en la mía">
        <ListaVinculos direccion="me_acceden" vacio="Nadie más puede actuar en tu cuenta." />
      </Seccion>
      <Seccion titulo="Actividad en mi cuenta">
        <p className="text-xs text-muted">Incluye consultas e intentos, aunque no hayan cambiado nada.</p>
        <ListaActividad />
      </Seccion>
    </>
  );
}
