"use client";
import { buscarPerfiles } from "@prodo/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
    { id: string; correo: string; nombre: string | null }[]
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
          if (texto.includes("@")) ejecutar("compartir", { correo: texto.trim(), rol });
        }}
      >
        <div className="flex gap-2">
          <input
            className="campo"
            type="email"
            placeholder="Correo de la persona"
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
        {sugerencias.length > 0 && texto.length >= 3 && (
          <ul className="rounded-lg border border-zinc-200 dark:border-zinc-700">
            {sugerencias.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  onClick={() => ejecutar("compartir", { correo: p.correo, rol })}
                >
                  <b>{p.nombre ?? p.correo}</b> <span className="text-zinc-500">{p.correo}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button className="boton-primario" disabled={!texto.includes("@")}>
          Compartir
        </button>
        <p className="text-xs text-zinc-500">
          La persona debe haber entrado a ProDo al menos una vez. Si compartes un grupo, verá todo
          lo que tiene adentro.
        </p>
      </form>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <h3 className="mt-4 mb-2 text-sm font-semibold">Con acceso</h3>
      {lista.length === 0 && (
        <p className="text-sm text-zinc-500">Todavía no lo compartiste con nadie.</p>
      )}
      <ul className="flex flex-col gap-1">
        {lista.map((c) => (
          <li key={c.id} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">
              {c.perfil?.nombre ?? c.perfil?.correo ?? c.usuario_id}
            </span>
            <select
              className="rounded border border-zinc-300 bg-transparent px-1 py-1 text-xs dark:border-zinc-700"
              value={c.rol}
              onChange={(e) => ejecutar("compartir", { correo: c.usuario_id, rol: e.target.value })}
            >
              <option value="editor">Editor</option>
              <option value="lector">Lector</option>
            </select>
            <button
              className="text-red-600"
              aria-label="Quitar acceso"
              onClick={() => {
                if (confirm(`¿Quitarle el acceso a ${c.perfil?.correo ?? "esta persona"}?`)) {
                  ejecutar("dejar_de_compartir", { correo: c.usuario_id });
                }
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
