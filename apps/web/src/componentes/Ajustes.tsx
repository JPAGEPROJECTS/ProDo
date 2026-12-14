"use client";
import { actualizarPerfil, guardarSuscripcionPush, type Perfil } from "@prodo/core";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { guardarConfig } from "@/lib/config";
import { claves, usePerfil } from "@/lib/datos";
import { esNativo } from "@/lib/plataforma";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Modal } from "./Modal";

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

function base64AUint8(b64: string) {
  const relleno = "=".repeat((4 - (b64.length % 4)) % 4);
  const crudo = atob((b64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...crudo].map((c) => c.charCodeAt(0)));
}

export function Ajustes({ onCerrar }: { onCerrar: () => void }) {
  const { sesion } = useSesion();
  const { data: perfil } = usePerfil();
  const qc = useQueryClient();
  const [estadoPush, setEstadoPush] = useState<string | null>(null);
  const [oscuro, setOscuro] = useState(() => document.documentElement.classList.contains("dark"));
  const uid = sesion!.user.id;

  async function guardar(cambios: Partial<Perfil>) {
    qc.setQueryData<Perfil | null>(claves.perfil, (p) => (p ? { ...p, ...cambios } : p));
    try {
      await actualizarPerfil(supabase(), uid, cambios);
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
      setEstadoPush("¡Listo! Este dispositivo recibirá notificaciones.");
    } catch (e) {
      setEstadoPush("No se pudo activar: " + (e as Error).message);
    }
  }

  function cambiarTema(v: boolean) {
    setOscuro(v);
    document.documentElement.classList.toggle("dark", v);
    localStorage.setItem("prodo-tema", v ? "oscuro" : "claro");
  }

  const zona = perfil?.zona_horaria ?? "America/Panama";
  const zonas = ZONAS.includes(zona) ? ZONAS : [zona, ...ZONAS];

  return (
    <Modal titulo="Ajustes" onCerrar={onCerrar}>
      <div className="flex flex-col gap-4 text-sm">
        <div>
          <div className="font-medium">{perfil?.nombre ?? sesion?.user.email}</div>
          <div className="text-zinc-500">{sesion?.user.email}</div>
        </div>
        <label className="grid gap-1">
          <span className="font-medium">Zona horaria</span>
          <select
            className="campo"
            value={zona}
            onChange={(e) => guardar({ zona_horaria: e.target.value })}
          >
            {zonas.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-medium">Avisarme cuando…</legend>
          {(
            [
              ["notif_compartidos", "me compartan algo"],
              ["notif_asignaciones", "me asignen una tarea"],
              ["notif_recordatorios", "llegue un recordatorio"],
            ] as const
          ).map(([k, texto]) => (
            <label key={k} className="flex items-center gap-3">
              <input
                type="checkbox"
                className="h-5 w-5 accent-indigo-600"
                checked={perfil?.[k] ?? true}
                onChange={(e) => guardar({ [k]: e.target.checked })}
              />
              {texto}
            </label>
          ))}
        </fieldset>
        {!esNativo() && (
          <div>
            <button className="boton-primario" onClick={activarNotificaciones}>
              🔔 Activar notificaciones
            </button>
            {estadoPush && <p className="mt-2 text-zinc-600 dark:text-zinc-400">{estadoPush}</p>}
          </div>
        )}
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5 accent-indigo-600"
            checked={oscuro}
            onChange={(e) => cambiarTema(e.target.checked)}
          />
          Modo oscuro
        </label>
        <div className="flex flex-wrap gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
          <button className="boton-suave" onClick={() => supabase().auth.signOut()}>
            Cerrar sesión
          </button>
          {esNativo() && (
            <button
              className="boton-suave"
              onClick={async () => {
                await supabase().auth.signOut();
                guardarConfig(null);
                location.reload();
              }}
            >
              Cambiar servidor
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
