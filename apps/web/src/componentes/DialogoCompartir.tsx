"use client";
import { buscarPerfiles } from "@prodo/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { useAccion } from "@/lib/datos";
import { supabase } from "@/lib/supabase";
import { Modal } from "./Modal";

type Destino = { grupo_id: string } | { tarea_id: string };
interface Compartido {
  id: string;
  rol: "lector" | "editor";
  usuario_id: string;
  perfil: { correo: string; nombre: string | null } | null;
}

export function DialogoCompartir({
  destino,
  nombre,
  onCerrar,
}: {
  destino: Destino;
  nombre: string;
  onCerrar: () => void;
}) {
  const accion = useAccion();
  const qc = useQueryClient();
  const clave = ["compartidos", JSON.stringify(destino)];
  const { data: lista = [] } = useQuery({
    queryKey: clave,
    queryFn: () => accion<Compartido[]>("ver_compartidos", destino),
  });
  const [texto, setTexto] = useState("");
  const [sugerencias, setSugerencias] = useState<
    { id: string; correo: string; nombre: string | null; usuario: string | null }[]
  >([]);
  const [rol, setRol] = useState<"lector" | "editor">("editor");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      buscarPerfiles(supabase(), texto)
        .then(setSugerencias)
        .catch(() => setSugerencias([]));
    }, 250);
    return () => clearTimeout(t);
  }, [texto]);

  async function ejecutar(nombreAccion: string, args: Record<string, unknown>) {
    setError(null);
    try {
      await accion(nombreAccion, { ...destino, ...args });
      qc.invalidateQueries({ queryKey: clave });
      setTexto("");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Modal titulo={`Compartir "${nombre}"`} onCerrar={onCerrar}>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (texto.trim().length >= 3) ejecutar("compartir", { correo: texto.trim(), rol });
        }}
      >
        <div className="flex gap-2">
          <input
            className="campo"
            type="text"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="Correo o @usuario"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            list="sugerencias-perfiles"
          />
          <select
            className="campo w-28"
            value={rol}
            onChange={(e) => setRol(e.target.value as "lector" | "editor")}
          >
            <option value="editor">Editor</option>
            <option value="lector">Lector</option>
          </select>
        </div>
        {sugerencias.length > 0 && texto.trim().length >= 2 && (
          <ul className="tarjeta overflow-hidden">
            {sugerencias.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="min-h-11 w-full px-3 py-2 text-left text-sm transition hover:bg-surface-2"
                  onClick={() => ejecutar("compartir", { correo: p.correo, rol })}
                >
                  <b className="font-semibold">{p.nombre ?? p.correo}</b>{" "}
                  <span className="text-muted">{p.usuario ? `@${p.usuario} · ` : ""}{p.correo}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button className="boton-primario" disabled={texto.trim().length < 3}>
          Compartir
        </button>
        <p className="text-xs text-muted">
          La persona debe haber entrado a ProDo al menos una vez. Si compartes un grupo, verá todo
          lo que tiene adentro.
        </p>
      </form>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <h3 className="etiqueta-seccion mt-5 mb-2.5">Con acceso</h3>
      {lista.length === 0 && (
        <p className="text-sm text-muted">Todavía no lo compartiste con nadie.</p>
      )}
      <ul className="tarjeta flex flex-col px-3">
        {lista.map((c) => (
          <li key={c.id} className="flex min-h-12 items-center gap-2 border-t border-line text-sm first:border-t-0">
            <span className="min-w-0 flex-1 truncate">
              {c.perfil?.nombre ?? c.perfil?.correo ?? c.usuario_id}
            </span>
            <select
              className="h-8 rounded-lg border border-line-2 bg-surface-2 px-2 text-xs text-text-2"
              value={c.rol}
              onChange={(e) => ejecutar("compartir", { correo: c.usuario_id, rol: e.target.value })}
            >
              <option value="editor">Editor</option>
              <option value="lector">Lector</option>
            </select>
            <button
              className="grid h-10 w-10 place-items-center text-danger"
              aria-label="Quitar acceso"
              onClick={() => {
                if (confirm(`¿Quitarle el acceso a ${c.perfil?.correo ?? "esta persona"}?`)) {
                  ejecutar("dejar_de_compartir", { correo: c.usuario_id });
                }
              }}
            >
              <X size={16} strokeWidth={2} />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
