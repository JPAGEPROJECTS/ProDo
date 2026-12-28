"use client";
import type { Color, Grupo } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, FolderMinus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { claves, useAccion, useGrupos } from "@/lib/datos";
import { esGrupoDeListas } from "@/lib/listas";
import { navegar, useRuta } from "@/lib/ruta";
import { useSesion } from "@/lib/sesion";
import { DialogoCompartir } from "./DialogoCompartir";
import { Modal } from "./Modal";
import { SelectorColor } from "./SelectorColor";
import { SelectorFondo } from "./SelectorFondo";

/**
 * Crear o editar una lista o un grupo de listas (como en Microsoft To Do).
 * - grupo: el que se edita (null para crear).
 * - tipo: qué se crea cuando grupo es null.
 * - padreId: el grupo donde se crea la lista nueva.
 */
export function DialogoGrupo({
  grupo,
  padreId = null,
  tipo = "lista",
  onCerrar,
}: {
  grupo: Grupo | null;
  padreId?: string | null;
  tipo?: "lista" | "espacio";
  onCerrar: () => void;
}) {
  const esGrupo = grupo ? esGrupoDeListas(grupo) : tipo === "espacio";
  return esGrupo ? (
    <DialogoGrupoDeListas grupo={grupo} onCerrar={onCerrar} />
  ) : (
    <DialogoLista lista={grupo} padreId={padreId} onCerrar={onCerrar} />
  );
}

function useGuardar(onCerrar: () => void) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  async function hacer(f: () => Promise<unknown>) {
    setError(null);
    try {
      await f();
      qc.invalidateQueries({ queryKey: claves.grupos });
      onCerrar();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return { error, hacer };
}

function DialogoLista({
  lista,
  padreId,
  onCerrar,
}: {
  lista: Grupo | null;
  padreId: string | null;
  onCerrar: () => void;
}) {
  const accion = useAccion();
  const { sesion } = useSesion();
  const ruta = useRuta();
  const { data: grupos = [] } = useGrupos();
  const [nombre, setNombre] = useState(lista?.nombre ?? "");
  const [color, setColor] = useState<Color>(lista?.color ?? "ninguno");
  const [icono, setIcono] = useState(lista?.icono ?? "");
  const [fondo, setFondo] = useState<string | null>(lista?.fondo ?? null);
  const [padre, setPadre] = useState<string>((lista ? lista.padre_id : padreId) ?? "");
  const [compartir, setCompartir] = useState(false);
  const { error, hacer } = useGuardar(onCerrar);
  const esDueno = !lista || lista.dueno_id === sesion?.user.id;
  // Solo se mueve a mis grupos: el grupo es de quien lo creó
  const misGrupos = grupos.filter(
    (g) => esGrupoDeListas(g) && !g.archivado && g.dueno_id === sesion?.user.id,
  );
  // Si la lista está en un grupo que no es mío (me la compartieron dentro de uno), no se toca
  const padreAjeno = Boolean(lista?.padre_id && !misGrupos.some((g) => g.id === lista.padre_id));

  if (compartir && lista) {
    return (
      <DialogoCompartir
        destino={{ grupo_id: lista.id }}
        nombre={lista.nombre}
        onCerrar={() => setCompartir(false)}
      />
    );
  }

  return (
    <Modal titulo={lista ? "Editar lista" : "Nueva lista"} onCerrar={onCerrar}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const datos = { nombre: nombre.trim(), color };
          const padreNuevo = padre || null;
          hacer(() =>
            lista
              ? accion("editar_grupo", {
                  id: lista.id,
                  ...datos,
                  icono: icono.trim() || null,
                  fondo,
                  ...(!padreAjeno && esDueno && padreNuevo !== lista.padre_id
                    ? { padre_id: padreNuevo }
                    : {}),
                })
              : accion<Grupo>("crear_grupo", {
                  ...datos,
                  tipo: "lista",
                  icono: icono.trim() || undefined,
                  padre_id: padreNuevo ?? undefined,
                }).then((g) => navegar({ grupo: g.id })),
          );
        }}
      >
        <div className="flex gap-2">
          <input
            className="campo !w-16 shrink-0 !px-1 text-center"
            placeholder="Ícono"
            maxLength={4}
            value={icono}
            onChange={(e) => setIcono(e.target.value)}
            aria-label="Ícono (opcional, un emoji)"
          />
          <input
            className="campo"
            autoFocus
            required
            placeholder="Nombre de la lista"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </div>
        {esDueno && !padreAjeno && misGrupos.length > 0 && (
          <label className="grid gap-1.5">
            <span className="etiqueta-seccion">Grupo</span>
            <select className="campo" value={padre} onChange={(e) => setPadre(e.target.value)}>
              <option value="">Sin grupo</option>
              {misGrupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="etiqueta-seccion -mb-2">Color</div>
        <SelectorColor valor={color} onCambio={setColor} />
        {lista && (
          <>
            <div className="etiqueta-seccion -mb-2">Fondo de la lista</div>
            <SelectorFondo valor={fondo} onCambio={setFondo} textoVacio="Usar el general" />
            <p className="-mt-2 text-xs text-muted">
              Se ve solo dentro de esta lista. Para Hoy y las demás vistas, elige el fondo en Ajustes → Fondo.
            </p>
          </>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="boton-primario h-[50px]">{lista ? "Guardar" : "Crear lista"}</button>
        {lista && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {esDueno && (
              <button type="button" className="boton-suave" onClick={() => setCompartir(true)}>
                <Users size={16} strokeWidth={2} /> Compartir
              </button>
            )}
            <button
              type="button"
              className="boton-suave"
              onClick={() =>
                hacer(async () => {
                  await accion("archivar_grupo", { id: lista.id, archivado: true });
                  if (ruta.grupo === lista.id) navegar({ vista: "hoy" });
                })
              }
            >
              <Archive size={16} strokeWidth={2} /> Archivar
            </button>
            {esDueno && (
              <button
                type="button"
                className="boton-peligro"
                onClick={() => {
                  if (confirm(`¿Borrar la lista "${lista.nombre}"? Sus tareas quedarán sin lista.`)) {
                    hacer(async () => {
                      await accion("borrar_grupo", { id: lista.id });
                      if (ruta.grupo === lista.id) navegar({ vista: "hoy" });
                    });
                  }
                }}
              >
                <Trash2 size={16} strokeWidth={2} /> Borrar
              </button>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

function DialogoGrupoDeListas({ grupo, onCerrar }: { grupo: Grupo | null; onCerrar: () => void }) {
  const accion = useAccion();
  const { sesion } = useSesion();
  const ruta = useRuta();
  const { data: grupos = [] } = useGrupos();
  const [nombre, setNombre] = useState(grupo?.nombre ?? "");
  const { error, hacer } = useGuardar(onCerrar);
  const esDueno = !grupo || grupo.dueno_id === sesion?.user.id;
  const cuantas = grupo ? grupos.filter((g) => g.padre_id === grupo.id).length : 0;

  return (
    <Modal titulo={grupo ? "Editar grupo" : "Nuevo grupo"} onCerrar={onCerrar}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          hacer(() =>
            grupo
              ? accion("editar_grupo", { id: grupo.id, nombre: nombre.trim() })
              : accion("crear_grupo", { nombre: nombre.trim(), tipo: "espacio" }),
          );
        }}
      >
        <input
          className="campo"
          autoFocus
          required
          placeholder="Nombre del grupo"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
        />
        <p className="-mt-2 text-xs text-muted">
          Un grupo junta varias listas. Arrastra una lista sobre el grupo, o elige el grupo al editar la lista.
        </p>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="boton-primario h-[50px]">{grupo ? "Guardar" : "Crear grupo"}</button>
        {grupo && esDueno && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <button
              type="button"
              className="boton-suave"
              onClick={() => {
                const aviso =
                  cuantas > 0
                    ? `¿Desagrupar "${grupo.nombre}"? Sus ${cuantas === 1 ? "lista queda suelta" : `${cuantas} listas quedan sueltas`}; no se borra ninguna tarea.`
                    : `¿Quitar el grupo "${grupo.nombre}"?`;
                if (confirm(aviso)) {
                  hacer(async () => {
                    await accion("borrar_grupo", { id: grupo.id });
                    if (ruta.grupo === grupo.id) navegar({ vista: "hoy" });
                  });
                }
              }}
            >
              <FolderMinus size={16} strokeWidth={2} /> {cuantas > 0 ? "Desagrupar listas" : "Quitar grupo"}
            </button>
          </div>
        )}
      </form>
    </Modal>
  );
}
