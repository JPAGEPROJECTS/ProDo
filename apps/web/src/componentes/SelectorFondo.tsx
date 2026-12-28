"use client";
import { FONDOS_INCLUIDOS } from "@prodo/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { borrarFondo, listarMisFondos, subirFondo, urlFondo, valorIncluido } from "@/lib/fondos";
import { useSesion } from "@/lib/sesion";

/** Elegir un fondo: ninguno, uno incluido o una imagen propia (y subir más). */
export function SelectorFondo({
  valor,
  onCambio,
  textoVacio = "Sin fondo",
}: {
  valor: string | null;
  onCambio: (v: string | null) => void;
  /** Texto de la opción "sin fondo" (en un grupo: "Usar el general"). */
  textoVacio?: string;
}) {
  const { sesion } = useSesion();
  const uid = sesion?.user.id ?? "";
  const qc = useQueryClient();
  const entrada = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: mios = [], isLoading } = useQuery({
    queryKey: ["fondos", uid],
    enabled: Boolean(uid),
    queryFn: () => listarMisFondos(uid),
  });
  const subidoElegido = mios.find((f) => f.url === valor);

  async function subir(archivo: File | undefined) {
    if (!archivo) return;
    setError(null);
    setSubiendo(true);
    try {
      const url = await subirFondo(uid, archivo);
      await qc.invalidateQueries({ queryKey: ["fondos", uid] });
      onCambio(url);
    } catch (e) {
      const m = (e as Error).message;
      setError(/fetch|network/i.test(m) ? "Necesitas conexión para subir imágenes." : `No se pudo subir: ${m}`);
    } finally {
      setSubiendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  async function borrar() {
    if (!subidoElegido || !confirm("¿Borrar esta imagen de tus fondos?")) return;
    setError(null);
    try {
      await borrarFondo(subidoElegido.ruta);
      onCambio(null);
      qc.invalidateQueries({ queryKey: ["fondos", uid] });
    } catch (e) {
      setError(`No se pudo borrar: ${(e as Error).message}`);
    }
  }

  const miniatura = (clave: string, elegido: boolean, etiqueta: string, contenido: React.ReactNode, alElegir: () => void) => (
    <button
      key={clave}
      type="button"
      role="radio"
      aria-checked={elegido}
      aria-label={etiqueta}
      title={etiqueta}
      onClick={alElegir}
      className={`relative aspect-[16/10] min-h-11 overflow-hidden rounded-[12px] border transition duration-150 ${
        elegido ? "border-accent ring-2 ring-accent" : "border-line-2 hover:border-text-2"
      }`}
    >
      {contenido}
      {elegido && (
        <span className="absolute right-1 bottom-1 grid h-5 w-5 place-items-center rounded-full bg-accent text-accent-ink">
          <Check size={13} strokeWidth={2.6} />
        </span>
      )}
    </button>
  );

  const imagen = (url: string) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
  );

  return (
    <div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2" role="radiogroup" aria-label="Fondo">
        {miniatura(
          "vacio",
          !valor,
          textoVacio,
          <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-surface-2 px-1 text-[11px] leading-tight text-muted">
            <Ban size={16} strokeWidth={2} />
            {textoVacio}
          </span>,
          () => onCambio(null),
        )}
        {FONDOS_INCLUIDOS.map((f) =>
          miniatura(f.id, valor === valorIncluido(f.id), f.nombre, imagen(urlFondo(valorIncluido(f.id))!), () =>
            onCambio(valorIncluido(f.id)),
          ),
        )}
        {mios.map((f, i) =>
          miniatura(f.ruta, valor === f.url, `Mi imagen ${i + 1}`, imagen(f.url), () => onCambio(f.url)),
        )}
        {isLoading && <span className="aspect-[16/10] animate-pulse rounded-[12px] bg-surface-2" aria-hidden />}
        <button
          type="button"
          onClick={() => entrada.current?.click()}
          disabled={subiendo || !uid}
          aria-label="Subir una imagen"
          className="flex aspect-[16/10] min-h-11 flex-col items-center justify-center gap-0.5 rounded-[12px] border border-dashed border-line-2 text-[11px] text-muted transition duration-150 hover:border-text-2 hover:text-text disabled:opacity-60"
        >
          {subiendo ? (
            <Loader2 size={16} strokeWidth={2} className="animate-spin" />
          ) : (
            <ImagePlus size={16} strokeWidth={2} />
          )}
          {subiendo ? "Subiendo…" : "Subir"}
        </button>
      </div>
      <input
        ref={entrada}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => subir(e.target.files?.[0])}
      />
      {subidoElegido && (
        <button
          type="button"
          onClick={borrar}
          className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm text-danger hover:underline"
        >
          <Trash2 size={15} strokeWidth={2} /> Borrar esta imagen
        </button>
      )}
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
