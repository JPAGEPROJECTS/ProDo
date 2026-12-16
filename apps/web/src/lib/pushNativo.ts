"use client";
// Avisos del servidor en el APK (te compartieron, te asignaron, recordatorios) con la app cerrada.
// Usa Firebase Cloud Messaging: el token del teléfono se guarda en suscripciones_push ('android')
// y la Edge Function enviar-push manda ahí cada notificación nueva.
// Si el APK se compiló sin google-services.json, register() falla y no pasa nada más.
import { PushNotifications } from "@capacitor/push-notifications";
import { guardarTokenAndroid } from "@prodo/core";
import { useEffect } from "react";
import { ProdoAlarmas } from "./alarmas";
import { esNativo } from "./plataforma";
import { navegar } from "./ruta";
import { useSesion } from "./sesion";
import { supabase } from "./supabase";

/** Canal con importancia alta: así Android lo muestra emergente arriba de la pantalla. */
export const CANAL_AVISOS = "prodo_avisos";

/** Abre lo que indica la URL del aviso: /tareas/<id> o /grupos/<id>. */
function abrirUrl(url: unknown) {
  if (typeof url !== "string") return;
  const m = url.match(/\/(tareas|grupos)\/([0-9a-f-]{36})/i);
  if (!m) return;
  navegar(m[1] === "tareas" ? { tarea: m[2] } : { grupo: m[2] });
}

export function usePushNativo() {
  const { sesion } = useSesion();
  const uid = sesion?.user.id;

  useEffect(() => {
    if (!esNativo() || !uid) return;
    let vivo = true;
    const subs = [
      PushNotifications.addListener("registration", ({ value }) => {
        if (vivo) guardarTokenAndroid(supabase(), uid, value).catch(() => {});
      }),
      PushNotifications.addListener("pushNotificationActionPerformed", (a) =>
        abrirUrl(a.notification.data?.url),
      ),
    ];

    (async () => {
      try {
        // Sin google-services.json, register() haría fallar la app: primero se pregunta
        const { configurado } = await ProdoAlarmas.firebase();
        if (!configurado || !vivo) return;
        await PushNotifications.createChannel({
          id: CANAL_AVISOS,
          name: "Avisos de ProDo",
          description: "Te compartieron algo, te asignaron una tarea o llegó un recordatorio",
          importance: 5,
          visibility: 1,
          vibration: true,
          lights: true,
        });
        let permiso = await PushNotifications.checkPermissions();
        if (permiso.receive === "prompt" || permiso.receive === "prompt-with-rationale") {
          permiso = await PushNotifications.requestPermissions();
        }
        if (permiso.receive === "granted") await PushNotifications.register();
      } catch {
        // APK sin Firebase configurado: solo quedan los avisos dentro de la app y las alarmas locales
      }
    })();

    return () => {
      vivo = false;
      subs.forEach((s) => s.then((x) => x.remove()));
    };
  }, [uid]);
}
