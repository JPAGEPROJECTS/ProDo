// Supabase Edge Function: supabase/functions/enviar-push/index.ts
// La llama un Database Webhook cada vez que se inserta una fila en "prodo.notificaciones".
// Envía la notificación a todos los dispositivos del usuario (Web Push y Expo).
//
// Secretos necesarios (supabase secrets set ...):
//   VAPID_PUBLIC, VAPID_PRIVATE   -> genéralos con: npx web-push generate-vapid-keys
//   VAPID_CONTACTO                -> ej. mailto:tu-correo@ejemplo.com
//   WEBHOOK_SECRET                -> cualquier texto largo; el mismo va en el header del webhook
//   FCM_CUENTA_SERVICIO           -> JSON de la cuenta de servicio de Firebase (avisos al APK).
//                                    Sin él, los dispositivos Android se saltan.

import webpush from "npm:web-push@3";
import { createClient } from "npm:@supabase/supabase-js@2";
import { importPKCS8, SignJWT } from "npm:jose@5";

webpush.setVapidDetails(
  Deno.env.get("VAPID_CONTACTO")!,
  Deno.env.get("VAPID_PUBLIC")!,
  Deno.env.get("VAPID_PRIVATE")!,
);

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { db: { schema: "prodo" } }, // ProDo vive en su propio esquema (base compartida)
);

// ---------- Firebase Cloud Messaging (APK) ----------

interface CuentaServicio {
  project_id: string;
  client_email: string;
  private_key: string;
}

const cuentaFcm: CuentaServicio | null = (() => {
  try {
    const j = Deno.env.get("FCM_CUENTA_SERVICIO");
    return j ? JSON.parse(j) : null;
  } catch {
    return null;
  }
})();

let tokenFcm: { valor: string; vence: number } | null = null;

/** Token OAuth de Google para la API de FCM (dura 1 hora; se reutiliza). */
async function accesoFcm(c: CuentaServicio) {
  if (tokenFcm && tokenFcm.vence > Date.now() + 60_000) return tokenFcm.valor;
  const ahora = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(c.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(ahora)
    .setExpirationTime(ahora + 3600)
    .sign(await importPKCS8(c.private_key, "RS256"));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  if (!r.ok) throw new Error(`OAuth de Google: ${r.status} ${await r.text()}`);
  const j = await r.json();
  tokenFcm = { valor: j.access_token, vence: Date.now() + j.expires_in * 1000 };
  return tokenFcm.valor;
}

/** Envía al teléfono; devuelve false si el token ya no sirve (app desinstalada). */
async function enviarFcm(
  token: string,
  m: { titulo: string; cuerpo: string; url: string },
  tipo: string,
  tareaId: string | null,
) {
  if (!cuentaFcm) return true;
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${cuentaFcm.project_id}/messages:send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${await accesoFcm(cuentaFcm)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: m.titulo, body: m.cuerpo },
        data: { url: m.url, tipo, tarea_id: tareaId ?? "" },
        android: {
          priority: "HIGH",
          notification: {
            channel_id: "prodo_avisos",
            // Misma etiqueta que la alarma local de esa tarea: si llegan las dos, no sale doble
            ...(tipo === "recordatorio" && tareaId ? { tag: `prodo-rec-${tareaId}` } : {}),
            notification_priority: "PRIORITY_MAX",
            visibility: "PUBLIC",
            default_sound: true,
            default_vibrate_timings: true,
          },
        },
      },
    }),
  });
  if (r.ok) return true;
  const texto = await r.text();
  if (r.status === 404 || texto.includes("UNREGISTERED")) return false;
  console.error("FCM", r.status, texto);
  return true;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-webhook-secret") !== Deno.env.get("WEBHOOK_SECRET")) {
    return new Response("No autorizado", { status: 401 });
  }

  const { record } = await req.json(); // fila nueva de "notificaciones"

  const { data: dispositivos } = await supabase
    .from("suscripciones_push")
    .select("*")
    .eq("usuario_id", record.usuario_id);

  const mensaje = {
    titulo: record.titulo,
    cuerpo: record.cuerpo ?? "",
    url: record.url ?? "/",
  };

  await Promise.all((dispositivos ?? []).map(async (d) => {
    try {
      if (d.plataforma === "android") {
        const sirve = await enviarFcm(d.endpoint, mensaje, record.tipo, record.tarea_id ?? null);
        if (!sirve) await supabase.from("suscripciones_push").delete().eq("id", d.id);
      } else if (d.plataforma === "web") {
        await webpush.sendNotification(
          { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
          JSON.stringify(mensaje),
        );
      } else {
        // Expo (cuando pases a React Native): servicio gratuito de Expo
        await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: d.endpoint,
            title: mensaje.titulo,
            body: mensaje.cuerpo,
            data: { url: mensaje.url },
          }),
        });
      }
    } catch (e) {
      // Suscripción vencida o desinstalada: se borra para no seguir intentando
      const codigo = (e as { statusCode?: number }).statusCode;
      if (codigo === 404 || codigo === 410) {
        await supabase.from("suscripciones_push").delete().eq("id", d.id);
      }
    }
  }));

  return new Response("ok");
});
