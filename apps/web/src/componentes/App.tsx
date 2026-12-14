"use client";
import { useEffect, useState } from "react";
import { leerConfig } from "@/lib/config";
import { useGrupos, useTiempoRealGeneral } from "@/lib/datos";
import { useRuta } from "@/lib/ruta";
import { ProveedorSesion, useSesion } from "@/lib/sesion";
import { BarraLateral } from "./BarraLateral";
import { Campanita } from "./Campanita";
import { Chat } from "./Chat";
import { ConfigServidor } from "./ConfigServidor";
import { EditorTarea } from "./EditorTarea";
import { ListaTareas } from "./ListaTareas";
import { Login } from "./Login";
import { navegar } from "@/lib/ruta";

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
  const { cargando, sesion } = useSesion();
  if (cargando) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-zinc-400">Cargando…</div>
    );
  }
  return sesion ? <Principal /> : <Login />;
}

function Principal() {
  const ruta = useRuta();
  const [menu, setMenu] = useState(false);
  const { data: grupos } = useGrupos();
  useTiempoRealGeneral();

  // Cierra el menú lateral en el celular al navegar
  useEffect(() => setMenu(false), [ruta.vista, ruta.grupo, ruta.etiqueta]);

  const grupo = grupos?.find((g) => g.id === ruta.grupo);
  const titulo = grupo
    ? `${grupo.icono ?? ""} ${grupo.nombre}`.trim()
    : ruta.etiqueta
      ? "Etiqueta"
      : {
          hoy: "Hoy",
          proximas: "Próximas",
          asignadas: "Asignadas a mí",
          bandeja: "Sin grupo",
          todas: "Todas",
        }[ruta.vista ?? "hoy"];

  return (
    <div className="flex h-dvh overflow-hidden">
      {/* Barra lateral: fija en escritorio, cajón en el celular */}
      <div
        className={`fixed inset-0 z-30 bg-black/40 lg:hidden ${menu ? "" : "hidden"}`}
        onClick={() => setMenu(false)}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 transform border-r border-zinc-200 bg-zinc-50 transition-transform lg:static lg:translate-x-0 dark:border-zinc-800 dark:bg-zinc-900 ${
          menu ? "translate-x-0" : "-translate-x-full"
        }`}
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <BarraLateral />
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-1 border-b border-zinc-200 px-2 py-1 dark:border-zinc-800">
          <button className="boton-icono lg:hidden" aria-label="Menú" onClick={() => setMenu(true)}>
            ☰
          </button>
          <h1 className="min-w-0 flex-1 truncate px-2 text-lg font-semibold">{titulo}</h1>
          <button
            className="boton-icono"
            aria-label="Chat con IA"
            title="Asistente (Gemini)"
            onClick={() => navegar({ chat: !ruta.chat })}
          >
            ✨
          </button>
          <Campanita />
        </header>
        <div className="flex min-h-0 flex-1">
          <section
            className={`min-w-0 flex-1 overflow-y-auto ${ruta.tarea ? "hidden md:block" : ""}`}
          >
            <ListaTareas ruta={ruta} />
          </section>
          {ruta.tarea && (
            <section className="fixed inset-0 z-20 flex flex-col overflow-y-auto bg-white md:static md:z-auto md:w-[min(560px,55%)] md:border-l md:border-zinc-200 dark:bg-zinc-950 md:dark:border-zinc-800">
              <EditorTarea key={ruta.tarea} id={ruta.tarea} />
            </section>
          )}
        </div>
      </main>

      {ruta.chat && <Chat />}
    </div>
  );
}
