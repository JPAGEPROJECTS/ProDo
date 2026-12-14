// Supabase Edge Function: supabase/functions/enviar-push/index.ts
// La llama un Database Webhook cada vez que se inserta una fila en "prodo.notificaciones".
// Envía la notificación a todos los dispositivos del usuario (Web Push y Expo).
//
// Secretos necesarios (supabase secrets set ...):
//   VAPID_PUBLIC, VAPID_PRIVATE   -> genéralos con: npx web-push generate-vapid-keys
//   VAPID_CONTACTO                -> ej. mailto:tu-correo@ejemplo.com
//   WEBHOOK_SECRET                -> cualquier texto largo; el mismo va en el header del webhook

import webpush from "npm:web-push@3";
import { createClient } from "npm:@supabase/supabase-js@2";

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
      if (d.plataforma === "web") {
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
