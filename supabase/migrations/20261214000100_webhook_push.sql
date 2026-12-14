-- Webhook de notificaciones: al insertar en prodo.notificaciones se llama a la Edge Function "enviar-push".
-- Equivale al "Database Webhook" del panel, pero en SQL y sin el secreto en el código:
-- la URL y el secreto se leen de Supabase Vault. Si no están (desarrollo local), no hace nada.
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/enviar-push', 'prodo_url_enviar_push');
--   select vault.create_secret('<WEBHOOK_SECRET>', 'prodo_webhook_secret');
create extension if not exists pg_net with schema extensions;

create or replace function prodo.llamar_enviar_push() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  url     text;
  secreto text;
begin
  select decrypted_secret into url from vault.decrypted_secrets where name = 'prodo_url_enviar_push';
  select decrypted_secret into secreto from vault.decrypted_secrets where name = 'prodo_webhook_secret';
  if url is null or secreto is null then
    return new;
  end if;
  perform net.http_post(
    url := url,
    body := jsonb_build_object('type', 'INSERT', 'schema', 'prodo', 'table', 'notificaciones', 'record', to_jsonb(new)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', secreto)
  );
  return new;
end; $$;

create trigger notificaciones_enviar_push
after insert on prodo.notificaciones
for each row execute function prodo.llamar_enviar_push();
