-- ============================================================================
-- ProDo en una base de datos COMPARTIDA
-- Todo vive en el esquema "prodo" para no chocar con las tablas de otras apps
-- (los nombres de tablas y columnas son los mismos del esquema original).
-- No toca tablas de otros esquemas: solo lee auth.users (claves foráneas) y usa auth.uid().
-- ============================================================================
create schema if not exists prodo;
set search_path = prodo, public, extensions;

-- Esquema de la app de tareas con IA (Supabase / PostgreSQL)
-- - Tareas con bloques mixtos (texto, checkbox, título, separador) y colores.
-- - Agrupación flexible: "grupos" anidables de distintos tipos (espacio, proyecto, lista, sección)
--   más etiquetas para agrupar de forma transversal.
-- - Compartir un grupo (con todo lo que tiene adentro) o una tarea suelta, como lector o editor.

create type color_app as enum (
  'ninguno', 'rojo', 'naranja', 'amarillo', 'verde', 'azul', 'morado', 'rosado', 'gris'
);
create type tipo_bloque as enum ('texto', 'checkbox', 'titulo', 'separador');
create type tipo_grupo  as enum ('espacio', 'proyecto', 'lista', 'seccion');
create type rol_compartido as enum ('lector', 'editor');

-- Perfil público mínimo, para buscar a quién compartirle (por correo)
create table perfiles (
  id      uuid primary key references auth.users(id) on delete cascade,
  correo  text not null unique,
  nombre  text,
  zona_horaria          text not null default 'America/Panama',
  notif_compartidos     boolean not null default true,   -- avisar cuando te comparten algo
  notif_recordatorios   boolean not null default true,   -- avisar recordatorios y fechas límite
  notif_asignaciones    boolean not null default true    -- avisar cuando te asignan una tarea
);

-- Grupos anidables: Espacio "UTP" > Proyecto "Tesis" > Lista "Pendientes" > Sección "Capítulo 1"
create table grupos (
  id          uuid primary key default gen_random_uuid(),
  dueno_id    uuid not null references auth.users(id) on delete cascade,
  padre_id    uuid references grupos(id) on delete cascade,
  tipo        tipo_grupo not null default 'lista',
  nombre      text not null,
  descripcion text,
  color       color_app not null default 'ninguno',
  icono       text,                       -- emoji opcional
  archivado   boolean not null default false,
  posicion    integer not null default 0,
  creado_en   timestamptz not null default now(),
  check (padre_id is null or padre_id <> id)
);

-- Tareas (pueden ir sueltas, sin grupo)
create table tareas (
  id              uuid primary key default gen_random_uuid(),
  dueno_id        uuid not null references auth.users(id) on delete cascade,
  grupo_id        uuid references grupos(id) on delete set null,
  asignado_a      uuid references auth.users(id) on delete set null,  -- opcional, en proyectos compartidos
  titulo          text not null,
  color           color_app not null default 'ninguno',
  completada      boolean not null default false,
  fecha_limite    timestamptz,
  recordatorio    timestamptz,             -- por defecto 1 hora antes de la fecha límite
  recordatorio_enviado boolean not null default false,
  posicion        integer not null default 0,
  creada_por_ia   boolean not null default false,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);

-- Bloques: contenido mixto de cada tarea
create table bloques (
  id          uuid primary key default gen_random_uuid(),
  tarea_id    uuid not null references tareas(id) on delete cascade,
  tipo        tipo_bloque not null,
  contenido   text not null default '',
  marcado     boolean not null default false,
  color       color_app not null default 'ninguno',
  nivel       smallint not null default 0 check (nivel between 0 and 3),
  posicion    integer not null,
  creado_en   timestamptz not null default now()
);

-- Etiquetas personales: agrupan tareas de distintos grupos (#urgente, #compras, #ia)
create table etiquetas (
  id        uuid primary key default gen_random_uuid(),
  dueno_id  uuid not null references auth.users(id) on delete cascade,
  nombre    text not null,
  color     color_app not null default 'ninguno',
  unique (dueno_id, nombre)
);

create table tarea_etiquetas (
  tarea_id     uuid not null references tareas(id) on delete cascade,
  etiqueta_id  uuid not null references etiquetas(id) on delete cascade,
  primary key (tarea_id, etiqueta_id)
);

-- Compartidos: una fila comparte UN grupo (con todo su contenido) o UNA tarea con un usuario
create table compartidos (
  id            uuid primary key default gen_random_uuid(),
  grupo_id      uuid references grupos(id) on delete cascade,
  tarea_id      uuid references tareas(id) on delete cascade,
  usuario_id    uuid not null references auth.users(id) on delete cascade,
  rol           rol_compartido not null default 'editor',
  compartido_en timestamptz not null default now(),
  check ((grupo_id is null) <> (tarea_id is null)),
  unique (grupo_id, usuario_id),
  unique (tarea_id, usuario_id)
);

create index on grupos (dueno_id, padre_id, posicion);
create index on tareas (dueno_id, grupo_id, posicion);
create index on bloques (tarea_id, posicion);
create index on compartidos (usuario_id);
create index on tarea_etiquetas (etiqueta_id);

-- ---------- Evitar ciclos en grupos (A dentro de B dentro de A) ----------
create or replace function evitar_ciclo_grupo() returns trigger as $$
begin
  if new.padre_id is not null and exists (
    with recursive ancestros as (
      select id, padre_id from grupos where id = new.padre_id
      union all
      select g.id, g.padre_id from grupos g join ancestros a on g.id = a.padre_id
    )
    select 1 from ancestros where id = new.id
  ) then
    raise exception 'Un grupo no puede quedar dentro de sí mismo';
  end if;
  return new;
end; $$ language plpgsql set search_path = prodo, public;

create trigger grupos_sin_ciclos
before insert or update of padre_id on grupos
for each row execute function evitar_ciclo_grupo();

-- ---------- Funciones de permisos ----------
-- Rol en un grupo: se hereda de cualquier grupo padre (si te comparten el proyecto, ves sus listas)
create or replace function rol_en_grupo(p_grupo uuid) returns text
language sql stable security definer set search_path = prodo, public as $$
  with recursive cadena as (
    select id, padre_id, dueno_id from grupos where id = p_grupo
    union all
    select g.id, g.padre_id, g.dueno_id from grupos g join cadena c on g.id = c.padre_id
  )
  select case
    when exists (select 1 from cadena where dueno_id = auth.uid()) then 'dueno'
    when exists (select 1 from compartidos s join cadena c on s.grupo_id = c.id
                 where s.usuario_id = auth.uid() and s.rol = 'editor') then 'editor'
    when exists (select 1 from compartidos s join cadena c on s.grupo_id = c.id
                 where s.usuario_id = auth.uid()) then 'lector'
  end
$$;

-- Rol en una tarea: dueño > compartida directa > heredada de su grupo
create or replace function rol_en_tarea(p_tarea uuid) returns text
language sql stable security definer set search_path = prodo, public as $$
  select case
    when t.dueno_id = auth.uid() then 'dueno'
    when exists (select 1 from compartidos c where c.tarea_id = t.id and c.usuario_id = auth.uid() and c.rol = 'editor')
      or rol_en_grupo(t.grupo_id) in ('dueno', 'editor') then 'editor'
    when exists (select 1 from compartidos c where c.tarea_id = t.id and c.usuario_id = auth.uid())
      or rol_en_grupo(t.grupo_id) = 'lector' then 'lector'
  end
  from tareas t where t.id = p_tarea
$$;

-- Mantener actualizado_en de la tarea cuando cambian sus bloques
create or replace function tocar_tarea() returns trigger as $$
begin
  update tareas set actualizado_en = now()
  where id = coalesce(new.tarea_id, old.tarea_id);
  return null;
end; $$ language plpgsql set search_path = prodo, public;

create trigger bloques_tocan_tarea
after insert or update or delete on bloques
for each row execute function tocar_tarea();

-- ---------- Seguridad por filas ----------
alter table perfiles        enable row level security;
alter table grupos          enable row level security;
alter table tareas          enable row level security;
alter table bloques         enable row level security;
alter table etiquetas       enable row level security;
alter table tarea_etiquetas enable row level security;
alter table compartidos     enable row level security;

-- Perfiles
create policy "ver perfiles" on perfiles for select using (auth.uid() is not null);
create policy "mi perfil" on perfiles for all using (id = auth.uid()) with check (id = auth.uid());

-- Grupos: un editor puede crear subgrupos dentro de algo compartido
create policy "ver grupos" on grupos for select using (rol_en_grupo(id) is not null);
create policy "crear grupos" on grupos for insert with check (
  dueno_id = auth.uid() and (padre_id is null or rol_en_grupo(padre_id) in ('dueno', 'editor'))
);
create policy "editar grupos" on grupos for update using (rol_en_grupo(id) in ('dueno', 'editor'));
create policy "borrar grupos" on grupos for delete using (dueno_id = auth.uid());

-- Tareas
create policy "ver tareas" on tareas for select using (rol_en_tarea(id) is not null);
create policy "crear tareas" on tareas for insert with check (
  dueno_id = auth.uid() and (grupo_id is null or rol_en_grupo(grupo_id) in ('dueno', 'editor'))
);
create policy "editar tareas" on tareas for update using (rol_en_tarea(id) in ('dueno', 'editor'));
create policy "borrar tareas" on tareas for delete using (rol_en_tarea(id) in ('dueno', 'editor'));

-- Bloques
create policy "ver bloques" on bloques for select using (rol_en_tarea(tarea_id) is not null);
create policy "editar bloques" on bloques for all
  using (rol_en_tarea(tarea_id) in ('dueno', 'editor'))
  with check (rol_en_tarea(tarea_id) in ('dueno', 'editor'));

-- Etiquetas: personales; cada quien etiqueta las tareas que puede ver
create policy "mis etiquetas" on etiquetas for all
  using (dueno_id = auth.uid()) with check (dueno_id = auth.uid());
create policy "mis etiquetados" on tarea_etiquetas for all
  using (exists (select 1 from etiquetas e where e.id = etiqueta_id and e.dueno_id = auth.uid()))
  with check (
    exists (select 1 from etiquetas e where e.id = etiqueta_id and e.dueno_id = auth.uid())
    and rol_en_tarea(tarea_id) is not null
  );

-- Compartidos: solo el dueño comparte o quita; cada quien ve lo que le compartieron
create policy "ver compartidos" on compartidos for select using (
  usuario_id = auth.uid()
  or rol_en_grupo(grupo_id) = 'dueno'
  or rol_en_tarea(tarea_id) = 'dueno'
);
create policy "gestionar compartidos" on compartidos for all
  using (rol_en_grupo(grupo_id) = 'dueno' or rol_en_tarea(tarea_id) = 'dueno')
  with check (rol_en_grupo(grupo_id) = 'dueno' or rol_en_tarea(tarea_id) = 'dueno');

-- ---------- Tiempo real ----------
-- Supabase Realtime envía los cambios al instante y respeta las políticas de arriba:
-- cada usuario solo recibe cambios de lo que puede ver.
-- Nota: en los DELETE solo llega el id de la fila; el cliente la quita de su estado por id.
alter publication supabase_realtime add table prodo.grupos, prodo.tareas, prodo.bloques, prodo.compartidos;

-- Ejemplo en el cliente (supabase-js), escuchando una tarea abierta:
--   supabase.channel('tarea-' + tareaId)
--     .on('postgres_changes',
--         { event: '*', schema: 'public', table: 'bloques', filter: 'tarea_id=eq.' + tareaId },
--         (cambio) => aplicarCambio(cambio))
--     .subscribe();

-- ---------- Notificaciones ----------
-- Flujo: algo pasa (te comparten, llega un recordatorio) -> se inserta una fila en "notificaciones"
-- -> un Database Webhook de Supabase llama a la Edge Function "enviar-push" -> llega al celular.
-- La misma tabla sirve como bandeja de notificaciones dentro de la app (campanita).

create table notificaciones (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references auth.users(id) on delete cascade,
  tipo        text not null check (tipo in ('compartido', 'recordatorio', 'asignada')),
  titulo      text not null,
  cuerpo      text,
  url         text,                       -- a dónde lleva al tocarla
  tarea_id    uuid references tareas(id) on delete cascade,
  grupo_id    uuid references grupos(id) on delete cascade,
  leida       boolean not null default false,
  creado_en   timestamptz not null default now()
);
create index on notificaciones (usuario_id, leida, creado_en desc);

-- Suscripciones de cada dispositivo (Web Push ahora; 'expo' cuando pases a React Native)
create table suscripciones_push (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references auth.users(id) on delete cascade,
  plataforma  text not null default 'web' check (plataforma in ('web', 'expo')),
  endpoint    text not null unique,       -- en Expo: el ExpoPushToken
  p256dh      text,                       -- solo web
  auth        text,                       -- solo web
  creado_en   timestamptz not null default now()
);

alter table notificaciones     enable row level security;
alter table suscripciones_push enable row level security;

-- Cada quien lee y marca como leídas las suyas; solo el sistema las crea
create policy "ver mis notificaciones" on notificaciones for select using (usuario_id = auth.uid());
create policy "marcar leidas" on notificaciones for update using (usuario_id = auth.uid());
create policy "borrar mis notificaciones" on notificaciones for delete using (usuario_id = auth.uid());

create policy "mis dispositivos" on suscripciones_push for all
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

alter publication supabase_realtime add table prodo.notificaciones;

-- Todos los que tienen acceso a una tarea (dueño, compartida directa o por cualquier grupo padre)
create or replace function usuarios_de_tarea(p_tarea uuid) returns setof uuid
language sql stable security definer set search_path = prodo, public as $$
  with recursive cadena as (
    select g.id, g.padre_id, g.dueno_id from grupos g join tareas t on t.grupo_id = g.id where t.id = p_tarea
    union all
    select g.id, g.padre_id, g.dueno_id from grupos g join cadena c on g.id = c.padre_id
  )
  select dueno_id from tareas where id = p_tarea
  union select dueno_id from cadena
  union select usuario_id from compartidos where tarea_id = p_tarea
  union select s.usuario_id from compartidos s join cadena c on s.grupo_id = c.id
$$;

-- 1) Aviso cuando te comparten algo
create or replace function notificar_compartido() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  quien  text;
  que    text;
begin
  if not exists (select 1 from perfiles where id = new.usuario_id and notif_compartidos) then
    return new;
  end if;
  select coalesce(nombre, correo) into quien from perfiles where id = auth.uid();
  if new.grupo_id is not null then
    select nombre into que from grupos where id = new.grupo_id;
  else
    select titulo into que from tareas where id = new.tarea_id;
  end if;
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id, grupo_id)
  values (
    new.usuario_id, 'compartido',
    coalesce(quien, 'Alguien') || ' te compartió "' || que || '"',
    case new.rol when 'editor' then 'Puedes verlo y editarlo' else 'Puedes verlo' end,
    case when new.grupo_id is not null then '/grupos/' || new.grupo_id else '/tareas/' || new.tarea_id end,
    new.tarea_id, new.grupo_id
  );
  return new;
end; $$;

create trigger compartidos_notifican
after insert on compartidos
for each row execute function notificar_compartido();

-- 2) Recordatorio: por defecto 1 hora antes de la fecha límite; si cambia, se vuelve a enviar
create or replace function ajustar_recordatorio() returns trigger as $$
begin
  if tg_op = 'INSERT' then
    if new.recordatorio is null and new.fecha_limite is not null then
      new.recordatorio := new.fecha_limite - interval '1 hour';
    end if;
  else
    if new.fecha_limite is distinct from old.fecha_limite
       and new.recordatorio is not distinct from old.recordatorio then
      new.recordatorio := new.fecha_limite - interval '1 hour';
    end if;
    if new.recordatorio is distinct from old.recordatorio then
      new.recordatorio_enviado := false;
    end if;
  end if;
  return new;
end; $$ language plpgsql set search_path = prodo, public;

create trigger tareas_recordatorio
before insert or update of fecha_limite, recordatorio on tareas
for each row execute function ajustar_recordatorio();

-- Cada minuto: busca recordatorios vencidos y avisa a todos los que tienen acceso a la tarea
create or replace function enviar_recordatorios() returns void
language sql security definer set search_path = prodo, public as $$
  with pendientes as (
    update tareas set recordatorio_enviado = true
    where recordatorio <= now() and not recordatorio_enviado and not completada
    returning id, titulo, fecha_limite
  )
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
  select u.uid, 'recordatorio', 'Recordatorio: ' || p.titulo,
         case when p.fecha_limite is not null
              then 'Vence ' || to_char(p.fecha_limite at time zone pf.zona_horaria, 'DD/MM HH12:MI AM')
              else 'Tienes esta tarea pendiente' end,
         '/tareas/' || p.id, p.id
  from pendientes p
  cross join lateral usuarios_de_tarea(p.id) as u(uid)
  join perfiles pf on pf.id = u.uid and pf.notif_recordatorios
$$;

-- pg_cron es de toda la base: si ya está activo no pasa nada. El job lleva prefijo para no chocar con otras apps.
create extension if not exists pg_cron;
select cron.schedule('prodo-enviar-recordatorios', '* * * * *', 'select prodo.enviar_recordatorios()');

-- ---------- Asignaciones ----------
create index on tareas (asignado_a);

-- Solo se puede asignar a alguien que tenga acceso a la tarea; y se le avisa
create or replace function validar_y_notificar_asignacion() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  quien text;
begin
  if new.asignado_a is null or new.asignado_a is not distinct from old.asignado_a then
    return new;
  end if;
  if new.asignado_a <> new.dueno_id
     and not exists (select 1 from usuarios_de_tarea(new.id) u where u = new.asignado_a)
     and tg_op = 'UPDATE' then
    raise exception 'Esa persona no tiene acceso a esta tarea';
  end if;
  if new.asignado_a <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
     and exists (select 1 from perfiles where id = new.asignado_a and notif_asignaciones) then
    select coalesce(nombre, correo) into quien from perfiles where id = auth.uid();
    insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
    values (new.asignado_a, 'asignada',
            coalesce(quien, 'Alguien') || ' te asignó "' || new.titulo || '"',
            case when new.fecha_limite is not null then 'Tiene fecha límite' else null end,
            '/tareas/' || new.id, new.id);
  end if;
  return new;
end; $$;

-- En INSERT la fila aún no existe para notificaciones(tarea_id), así que se avisa en AFTER
create trigger tareas_asignacion_upd
before update of asignado_a on tareas
for each row execute function validar_y_notificar_asignacion();

create or replace function notificar_asignacion_nueva() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  quien text;
begin
  if new.asignado_a is null or new.asignado_a = auth.uid() then return null; end if;
  if not exists (select 1 from usuarios_de_tarea(new.id) u where u = new.asignado_a) then
    raise exception 'Esa persona no tiene acceso a esta tarea';
  end if;
  if exists (select 1 from perfiles where id = new.asignado_a and notif_asignaciones) then
    select coalesce(nombre, correo) into quien from perfiles where id = auth.uid();
    insert into notificaciones (usuario_id, tipo, titulo, url, tarea_id)
    values (new.asignado_a, 'asignada',
            coalesce(quien, 'Alguien') || ' te asignó "' || new.titulo || '"',
            '/tareas/' || new.id, new.id);
  end if;
  return null;
end; $$;

create trigger tareas_asignacion_ins
after insert on tareas
for each row execute function notificar_asignacion_nueva();

-- Vista útil: "Asignadas a mí" (respeta RLS porque usa security_invoker)
create view mis_asignadas with (security_invoker = true) as
  select * from tareas where asignado_a = auth.uid() and not completada;

-- Último paso (en el panel de Supabase, no en SQL):
-- Database > Webhooks > nuevo webhook en INSERT de "prodo.notificaciones"
-- que llame a la Edge Function "enviar-push" con el header x-webhook-secret.


-- ---------- Permisos del esquema ----------
-- Las tablas de un esquema nuevo no reciben permisos automáticos. RLS sigue decidiendo qué filas ve cada uno.
grant usage on schema prodo to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema prodo to authenticated, service_role;
grant usage, select on all sequences in schema prodo to authenticated, service_role;
grant execute on all functions in schema prodo to authenticated, service_role;
alter default privileges in schema prodo grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema prodo grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema prodo grant execute on functions to authenticated, service_role;

-- ---------- Exponer el esquema en la API ----------
-- En Supabase (nube) hazlo en el panel: Project Settings > Data API > Exposed schemas > agrega "prodo".
-- (En local lo hace supabase/config.jsonc.)


-- Al borrar un usuario (desde Auth, el panel u otra app del proyecto compartido), el borrado en cascada
-- elimina sus bloques y dispara tocar_tarea. Ese trigger corre con el rol de Auth (supabase_auth_admin),
-- que no tiene acceso al esquema prodo, y el borrado fallaba ("Database error deleting user").
-- Con security definer corre como su dueño, igual que las demás funciones de este esquema.
create or replace function prodo.tocar_tarea() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
begin
  update tareas set actualizado_en = now()
  where id = coalesce(new.tarea_id, old.tarea_id);
  return null;
end; $$;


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

-- "Mi día": cada persona elige tareas para su vista Hoy sin cambiar la fecha límite.
-- Es personal (los demás no lo ven, aunque la tarea sea compartida) y vale solo para la fecha
-- indicada: al día siguiente la tarea sale sola de Hoy. La fecha es el día local del usuario.
create table prodo.mi_dia (
  usuario_id uuid not null default auth.uid() references prodo.perfiles(id) on delete cascade,
  tarea_id   uuid not null references prodo.tareas(id) on delete cascade,
  fecha      date not null,
  creado_en  timestamptz not null default now(),
  primary key (usuario_id, tarea_id)
);

create index mi_dia_usuario_fecha on prodo.mi_dia (usuario_id, fecha);
create index mi_dia_tarea on prodo.mi_dia (tarea_id);

alter table prodo.mi_dia enable row level security;

-- Solo lo propio. Para agregar hay que poder ver la tarea (también sirve a los lectores).
create policy "ver mi dia" on prodo.mi_dia
  for select using (usuario_id = auth.uid());
create policy "agregar a mi dia" on prodo.mi_dia
  for insert with check (usuario_id = auth.uid() and prodo.rol_en_tarea(tarea_id) is not null);
create policy "cambiar mi dia" on prodo.mi_dia
  for update using (usuario_id = auth.uid())
  with check (usuario_id = auth.uid() and prodo.rol_en_tarea(tarea_id) is not null);
create policy "quitar de mi dia" on prodo.mi_dia
  for delete using (usuario_id = auth.uid());

grant select, insert, update, delete on prodo.mi_dia to authenticated, service_role;

-- Fondos: uno general por persona (perfiles.fondo) y, opcional, uno por grupo (grupos.fondo, lo ven
-- todos los que comparten el grupo). Valor: "incluido:<id>" (fondos que trae la app) o la URL pública
-- de una imagen subida al bucket prodo-fondos. null = sin fondo / usar el general.
alter table prodo.perfiles add column fondo text check (fondo is null or length(fondo) <= 500);
alter table prodo.grupos   add column fondo text check (fondo is null or length(fondo) <= 500);

-- Imágenes subidas: bucket público (para que el fondo de un grupo compartido lo vean todos y quede en
-- la caché del navegador). Cada persona sube, lista y borra solo en su carpeta: <usuario_id>/<archivo>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prodo-fondos', 'prodo-fondos', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "prodo-fondos: subir en su carpeta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'prodo-fondos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prodo-fondos: ver su carpeta" on storage.objects
  for select to authenticated
  using (bucket_id = 'prodo-fondos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prodo-fondos: borrar en su carpeta" on storage.objects
  for delete to authenticated
  using (bucket_id = 'prodo-fondos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Tareas que se repiten. Al completar una tarea con "repetir", la base crea la siguiente: misma tarea
-- (título, grupo, color, etiquetas, bloques con las casillas desmarcadas, asignación si la persona
-- sigue teniendo acceso) con la fecha límite siguiente, calculada en la zona horaria del dueño.
-- Lo hace un trigger para que funcione igual desde la web, el APK sin conexión, Claude y Gemini.
-- Si se completó tarde, la siguiente salta hasta una fecha que no haya pasado.
-- Limitación: no copia los "compartidos" directos de la tarea (avisarían en cada repetición);
-- en grupos compartidos no hace falta porque el acceso se hereda del grupo.
alter table prodo.tareas
  add column repetir text check (repetir in ('diaria', 'laborables', 'semanal', 'mensual', 'anual')),
  add column repetir_cada smallint not null default 1 check (repetir_cada between 1 and 365),
  add column repeticion_creada boolean not null default false;

create or replace function prodo.siguiente_repeticion(
  p_fecha timestamptz, p_repetir text, p_cada smallint, p_zona text
) returns timestamptz
language plpgsql stable set search_path = prodo, public as $$
declare
  local_ts timestamp := p_fecha at time zone p_zona;
  vueltas int := 0;
begin
  loop
    local_ts := case p_repetir
      when 'diaria'     then local_ts + make_interval(days => p_cada)
      when 'laborables' then local_ts + interval '1 day'
      when 'semanal'    then local_ts + make_interval(weeks => p_cada)
      when 'mensual'    then local_ts + make_interval(months => p_cada)
      when 'anual'      then local_ts + make_interval(years => p_cada)
    end;
    if p_repetir = 'laborables' then
      while extract(isodow from local_ts) > 5 loop
        local_ts := local_ts + interval '1 day';
      end loop;
    end if;
    vueltas := vueltas + 1;
    exit when (local_ts at time zone p_zona) > now() or vueltas >= 1000;
  end loop;
  return local_ts at time zone p_zona;
end; $$;

create or replace function prodo.repetir_tarea() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  zona text;
  base timestamptz;
  siguiente timestamptz;
  nuevo uuid := gen_random_uuid();
begin
  if new.repetir is null or new.repeticion_creada then
    return new;
  end if;
  select coalesce(p.zona_horaria, 'America/Panama') into zona from perfiles p where p.id = new.dueno_id;
  zona := coalesce(zona, 'America/Panama');
  -- Sin fecha límite: se toma hoy a las 23:59 (hora local del dueño)
  base := coalesce(new.fecha_limite, (date_trunc('day', now() at time zone zona) + interval '23 hours 59 minutes') at time zone zona);
  siguiente := siguiente_repeticion(base, new.repetir, new.repetir_cada, zona);

  insert into tareas (id, dueno_id, grupo_id, titulo, color, fecha_limite, recordatorio, posicion,
                      creada_por_ia, repetir, repetir_cada)
  values (nuevo, new.dueno_id, new.grupo_id, new.titulo, new.color, siguiente,
          case when new.recordatorio is not null and new.fecha_limite is not null
               then siguiente - (new.fecha_limite - new.recordatorio) end,
          new.posicion, new.creada_por_ia, new.repetir, new.repetir_cada);

  insert into bloques (tarea_id, tipo, contenido, marcado, color, nivel, posicion)
  select nuevo, b.tipo, b.contenido, false, b.color, b.nivel, b.posicion
  from bloques b where b.tarea_id = new.id;

  insert into tarea_etiquetas (tarea_id, etiqueta_id)
  select nuevo, te.etiqueta_id from tarea_etiquetas te where te.tarea_id = new.id;

  -- La asignación solo se copia si esa persona tiene acceso a la tarea nueva (vía el grupo)
  if new.asignado_a is not null
     and exists (select 1 from usuarios_de_tarea(nuevo) as u(uid) where u.uid = new.asignado_a) then
    update tareas set asignado_a = new.asignado_a where id = nuevo;
  end if;

  new.repeticion_creada := true;
  return new;
end; $$;

create trigger tareas_repetir
before update of completada on prodo.tareas
for each row
when (new.completada and not old.completada and new.repetir is not null)
execute function prodo.repetir_tarea();

-- La vista "Asignadas a mí" fijó sus columnas al crearse: se recrea para incluir las nuevas
create or replace view prodo.mis_asignadas with (security_invoker = true) as
  select * from prodo.tareas where asignado_a = auth.uid() and not completada;

-- Tareas fijadas (arriba de su lista, como las notas fijadas) y plantillas de tareas.

-- Fijar es de la tarea: en un grupo compartido la ven fijada todos.
alter table prodo.tareas add column fijada boolean not null default false;

-- La vista "Asignadas a mí" fija sus columnas al crearse: se recrea con la nueva
create or replace view prodo.mis_asignadas with (security_invoker = true) as
  select * from prodo.tareas where asignado_a = auth.uid() and not completada;

-- Plantillas personales: título, color y bloques (jsonb: [{tipo, contenido, marcado, color, nivel}])
create table prodo.plantillas (
  id        uuid primary key default gen_random_uuid(),
  dueno_id  uuid not null default auth.uid() references prodo.perfiles(id) on delete cascade,
  nombre    text not null check (length(nombre) between 1 and 80),
  titulo    text not null default '',
  color     prodo.color_app not null default 'ninguno',
  bloques   jsonb not null default '[]'::jsonb check (jsonb_typeof(bloques) = 'array'),
  creado_en timestamptz not null default now()
);

create index plantillas_dueno on prodo.plantillas (dueno_id);

alter table prodo.plantillas enable row level security;
create policy "ver mis plantillas" on prodo.plantillas for select using (dueno_id = auth.uid());
create policy "crear plantillas" on prodo.plantillas for insert with check (dueno_id = auth.uid());
create policy "editar mis plantillas" on prodo.plantillas for update
  using (dueno_id = auth.uid()) with check (dueno_id = auth.uid());
create policy "borrar mis plantillas" on prodo.plantillas for delete using (dueno_id = auth.uid());

grant select, insert, update, delete on prodo.plantillas to authenticated, service_role;

-- Recordatorios personales: cada persona pone los que quiera en una tarea (varios por tarea),
-- con repetición propia y opción de salir a pantalla completa en el teléfono.
-- No reemplazan a tareas.recordatorio (el aviso de la tarea para todos), lo complementan.
create table prodo.recordatorios (
  id                uuid primary key default gen_random_uuid(),
  tarea_id          uuid not null references prodo.tareas(id) on delete cascade,
  usuario_id        uuid not null default auth.uid() references prodo.perfiles(id) on delete cascade,
  cuando            timestamptz not null,       -- próxima vez que suena
  repetir           text check (repetir in ('diaria', 'laborables', 'semanal', 'mensual', 'anual')),
  repetir_cada      smallint not null default 1 check (repetir_cada between 1 and 365),
  pantalla_completa boolean not null default true,
  enviado           boolean not null default false,
  creado_en         timestamptz not null default now()
);

create index recordatorios_usuario on prodo.recordatorios (usuario_id, cuando);
create index recordatorios_tarea on prodo.recordatorios (tarea_id);
create index recordatorios_pendientes on prodo.recordatorios (cuando) where not enviado;

alter table prodo.recordatorios enable row level security;

-- Solo lo propio. Para crear o cambiar hay que poder ver la tarea.
create policy "ver mis recordatorios" on prodo.recordatorios
  for select using (usuario_id = auth.uid());
create policy "crear mis recordatorios" on prodo.recordatorios
  for insert with check (usuario_id = auth.uid() and prodo.rol_en_tarea(tarea_id) is not null);
create policy "cambiar mis recordatorios" on prodo.recordatorios
  for update using (usuario_id = auth.uid())
  with check (usuario_id = auth.uid() and prodo.rol_en_tarea(tarea_id) is not null);
create policy "borrar mis recordatorios" on prodo.recordatorios
  for delete using (usuario_id = auth.uid());

grant select, insert, update, delete on prodo.recordatorios to authenticated, service_role;

-- Si cambia la hora, vuelve a sonar
create or replace function prodo.rearmar_recordatorio() returns trigger
language plpgsql set search_path = prodo, public as $$
begin
  if new.cuando is distinct from old.cuando then
    new.enviado := false;
  end if;
  return new;
end; $$;

create trigger recordatorios_rearmar
before update of cuando on prodo.recordatorios
for each row execute function prodo.rearmar_recordatorio();

-- Preferencias de recordatorios en el perfil
alter table prodo.perfiles
  add column recordatorio_antes smallint default 60 check (recordatorio_antes between 0 and 10080),
  add column recordatorio_pantalla_completa boolean not null default true,
  add column posponer_min smallint not null default 10 check (posponer_min between 1 and 240);

comment on column prodo.perfiles.recordatorio_antes is
  'Minutos antes de la fecha límite para el aviso automático; null = sin aviso automático';

-- El aviso automático usa los minutos que eligió el dueño de la tarea (antes: siempre 1 hora)
create or replace function prodo.ajustar_recordatorio() returns trigger as $$
declare
  antes smallint;
begin
  select recordatorio_antes into antes from perfiles where id = new.dueno_id;
  if not found then antes := 60; end if;
  if tg_op = 'INSERT' then
    if new.recordatorio is null and new.fecha_limite is not null and antes is not null then
      new.recordatorio := new.fecha_limite - make_interval(mins => antes);
    end if;
  else
    if new.fecha_limite is distinct from old.fecha_limite
       and new.recordatorio is not distinct from old.recordatorio then
      new.recordatorio := case when antes is not null and new.fecha_limite is not null
                               then new.fecha_limite - make_interval(mins => antes) end;
    end if;
    if new.recordatorio is distinct from old.recordatorio then
      new.recordatorio_enviado := false;
    end if;
  end if;
  return new;
end; $$ language plpgsql set search_path = prodo, public;

-- El job de cada minuto ahora también atiende los recordatorios personales.
-- Los que se repiten avanzan a su próxima fecha; los de una vez quedan como enviados.
create or replace function prodo.enviar_recordatorios() returns void
language plpgsql security definer set search_path = prodo, public as $$
begin
  -- 1) Aviso de la tarea, para todos los que la ven (igual que antes)
  with pendientes as (
    update tareas set recordatorio_enviado = true
    where recordatorio <= now() and not recordatorio_enviado and not completada
    returning id, titulo, fecha_limite
  )
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
  select u.uid, 'recordatorio', 'Recordatorio: ' || p.titulo,
         case when p.fecha_limite is not null
              then 'Vence ' || to_char(p.fecha_limite at time zone pf.zona_horaria, 'DD/MM HH12:MI AM')
              else 'Tienes esta tarea pendiente' end,
         '/tareas/' || p.id, p.id
  from pendientes p
  cross join lateral usuarios_de_tarea(p.id) as u(uid)
  join perfiles pf on pf.id = u.uid and pf.notif_recordatorios;

  -- 2) Recordatorios personales
  with vencidos as (
    select r.id, r.usuario_id, r.repetir, r.repetir_cada, r.cuando, t.id as tarea_id, t.titulo,
           t.fecha_limite, t.completada, pf.zona_horaria, pf.notif_recordatorios
    from recordatorios r
    join tareas t on t.id = r.tarea_id
    join perfiles pf on pf.id = r.usuario_id
    where r.cuando <= now() and not r.enviado
    for update of r skip locked
  ),
  avanzados as (
    update recordatorios r
    set cuando  = case when v.repetir is not null and not v.completada
                       then siguiente_repeticion(v.cuando, v.repetir, v.repetir_cada, v.zona_horaria)
                       else r.cuando end,
        enviado = v.repetir is null or v.completada
    from vencidos v
    where r.id = v.id
    returning r.id
  )
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
  select v.usuario_id, 'recordatorio', 'Recordatorio: ' || v.titulo,
         case when v.fecha_limite is not null
              then 'Vence ' || to_char(v.fecha_limite at time zone v.zona_horaria, 'DD/MM HH12:MI AM')
              else 'Tienes esta tarea pendiente' end,
         '/tareas/' || v.tarea_id, v.tarea_id
  from vencidos v
  join avanzados a on a.id = v.id
  where not v.completada and v.notif_recordatorios;
end; $$;

-- El APK recibe avisos por Firebase Cloud Messaging: el token se guarda como dispositivo 'android'
alter table prodo.suscripciones_push drop constraint if exists suscripciones_push_plataforma_check;
alter table prodo.suscripciones_push
  add constraint suscripciones_push_plataforma_check check (plataforma in ('web', 'expo', 'android'));

-- Listas y grupos, como en Microsoft To Do.
--   lista   (tipo 'lista')   : tiene tareas. Va en la raíz o dentro de un grupo.
--   grupo   (tipo 'espacio') : carpeta que solo contiene listas. Siempre en la raíz y sin tareas.
--   sección (tipo 'seccion') : columna del tablero dentro de una lista.
-- 'proyecto' queda en el enum solo por compatibilidad: al guardarse se convierte en 'lista'.
-- Compartir un grupo sigue funcionando (rol_en_grupo se hereda), pero la app comparte listas.

set search_path = prodo, public;

-- ---------- 1) Convertir lo que ya existe ----------
-- Raíz con hijos que no son secciones (o 'espacio' sin tareas) -> grupo.
-- Nivel 1 dentro de un grupo -> lista. Nivel 1 bajo una lista -> sección (ya lo era).
-- Nivel 2: sección si ya lo era y cuelga de una lista dentro de un grupo.
-- Lo demás se aplana como lista dentro del grupo raíz (o en la raíz si no hay grupo).
do $$
declare
  r record;
  nueva uuid;
begin
  create temp table _nuevo on commit drop as
  with recursive a as (
    select id, padre_id, tipo, id as raiz, 0 as nivel from grupos where padre_id is null
    union all
    select g.id, g.padre_id, g.tipo, a.raiz, a.nivel + 1 from grupos g join a on g.padre_id = a.id
  ),
  raices_grupo as (
    select g.id from grupos g
    where g.padre_id is null and (
      exists (select 1 from grupos h where h.padre_id = g.id and h.tipo <> 'seccion')
      or (g.tipo = 'espacio' and not exists (select 1 from tareas t where t.grupo_id = g.id))
    )
  ),
  c as (
    select a.*, (a.raiz in (select id from raices_grupo)) as en_grupo from a
  )
  select id,
    case
      when nivel = 0 then (case when en_grupo then 'espacio' else 'lista' end)::tipo_grupo
      when nivel = 1 and en_grupo then 'lista'::tipo_grupo
      when nivel = 1 then 'seccion'::tipo_grupo
      when nivel = 2 and en_grupo and tipo = 'seccion' then 'seccion'::tipo_grupo
      else 'lista'::tipo_grupo
    end as tipo,
    case
      when nivel <= 1 then padre_id
      when nivel = 2 and en_grupo and tipo = 'seccion' then padre_id
      when en_grupo then raiz
    end as padre_id
  from c;

  update grupos g set tipo = n.tipo, padre_id = n.padre_id
  from _nuevo n
  where n.id = g.id and (g.tipo, g.padre_id) is distinct from (n.tipo, n.padre_id);

  -- Tareas que estaban directo en un grupo: pasan a una lista "General" dentro de él
  for r in
    select g.id, g.dueno_id, g.color from grupos g
    where g.tipo = 'espacio' and exists (select 1 from tareas t where t.grupo_id = g.id)
  loop
    nueva := gen_random_uuid();
    insert into grupos (id, dueno_id, padre_id, tipo, nombre, color, posicion)
    values (nueva, r.dueno_id, r.id, 'lista', 'General', r.color, -1);
    update tareas set grupo_id = nueva where grupo_id = r.id;
  end loop;
end $$;

-- ---------- 2) Reglas ----------
-- security definer: quien edita una lista compartida quizá no ve el grupo que la contiene
create or replace function validar_grupo() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  tipo_padre tipo_grupo;
begin
  if new.tipo = 'proyecto' then
    new.tipo := 'lista';
  end if;

  if new.padre_id is not null then
    select tipo into tipo_padre from grupos where id = new.padre_id;
  end if;

  if new.tipo = 'espacio' then
    if new.padre_id is not null then
      raise exception 'Un grupo no puede ir dentro de otro grupo ni de una lista';
    end if;
    if tg_op = 'UPDATE' and old.tipo <> 'espacio' then
      if exists (select 1 from tareas where grupo_id = new.id) then
        raise exception 'Esta lista tiene tareas: no puede convertirse en grupo';
      end if;
      if exists (select 1 from grupos where padre_id = new.id) then
        raise exception 'Esta lista tiene secciones: no puede convertirse en grupo';
      end if;
    end if;
  elsif new.tipo = 'lista' then
    if new.padre_id is not null and tipo_padre is distinct from 'espacio' then
      raise exception 'Una lista solo puede ir dentro de un grupo';
    end if;
    if tg_op = 'UPDATE' and old.tipo = 'espacio'
       and exists (select 1 from grupos where padre_id = new.id) then
      raise exception 'Este grupo tiene listas: sácalas antes de convertirlo en lista';
    end if;
  elsif new.tipo = 'seccion' then
    if tipo_padre is distinct from 'lista' then
      raise exception 'Una sección solo puede ir dentro de una lista';
    end if;
  end if;
  return new;
end; $$;

create trigger grupos_validar
before insert or update of tipo, padre_id on grupos
for each row execute function validar_grupo();

create or replace function validar_grupo_de_tarea() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
begin
  if new.grupo_id is not null
     and exists (select 1 from grupos where id = new.grupo_id and tipo = 'espacio') then
    raise exception 'Las tareas van en una lista, no en un grupo';
  end if;
  return new;
end; $$;

create trigger tareas_validar_grupo
before insert or update of grupo_id on tareas
for each row execute function validar_grupo_de_tarea();

alter table grupos alter column tipo set default 'lista';

-- ============================================================================
-- 20261219000000_usuario_recomendaciones_recordatorios.sql
-- ============================================================================
-- Mejoras pedidas el 2026-12-19:
-- 1) Nombre de usuario (@usuario) en el perfil, único, para buscar y asignar.
-- 2) Recordatorios que se repiten cada X minutos u horas.
-- 3) Espacio de recomendaciones: ideas y sugerencias para la app, visibles para todos.

-- 1) Nombre de usuario --------------------------------------------------------
alter table prodo.perfiles
  add column if not exists usuario text
  check (usuario ~ '^[a-z0-9_.]{3,30}$');

create unique index if not exists perfiles_usuario_unico on prodo.perfiles (usuario);

comment on column prodo.perfiles.usuario is
  'Nombre de usuario único (minúsculas, números, punto y guion bajo; 3 a 30). Se muestra como @usuario.';

-- 2) Recordatorios cada X minutos / horas ------------------------------------
alter table prodo.recordatorios drop constraint if exists recordatorios_repetir_check;
alter table prodo.recordatorios add constraint recordatorios_repetir_check
  check (repetir in ('minutos', 'horas', 'diaria', 'laborables', 'semanal', 'mensual', 'anual'));

create or replace function prodo.siguiente_repeticion(
  p_fecha timestamptz, p_repetir text, p_cada smallint, p_zona text
) returns timestamptz
language plpgsql stable set search_path = prodo, public as $$
declare
  local_ts timestamp := p_fecha at time zone p_zona;
  vueltas int := 0;
  paso interval;
begin
  -- Minutos y horas no dependen de la zona: se salta directo a la próxima vez futura
  if p_repetir in ('minutos', 'horas') then
    paso := case p_repetir when 'minutos' then make_interval(mins => p_cada)
                           else make_interval(hours => p_cada) end;
    if p_fecha > now() then return p_fecha + paso; end if;
    return p_fecha + paso * (floor(extract(epoch from now() - p_fecha) / extract(epoch from paso)) + 1);
  end if;
  loop
    local_ts := case p_repetir
      when 'diaria'     then local_ts + make_interval(days => p_cada)
      when 'laborables' then local_ts + interval '1 day'
      when 'semanal'    then local_ts + make_interval(weeks => p_cada)
      when 'mensual'    then local_ts + make_interval(months => p_cada)
      when 'anual'      then local_ts + make_interval(years => p_cada)
    end;
    if p_repetir = 'laborables' then
      while extract(isodow from local_ts) > 5 loop
        local_ts := local_ts + interval '1 day';
      end loop;
    end if;
    vueltas := vueltas + 1;
    exit when (local_ts at time zone p_zona) > now() or vueltas >= 1000;
  end loop;
  return local_ts at time zone p_zona;
end; $$;

-- 3) Recomendaciones ---------------------------------------------------------
create table if not exists prodo.recomendaciones (
  id         uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references prodo.perfiles(id) on delete cascade,
  texto      text not null check (char_length(btrim(texto)) between 1 and 1000),
  creado_en  timestamptz not null default now()
);

create index if not exists recomendaciones_fecha on prodo.recomendaciones (creado_en desc);

alter table prodo.recomendaciones enable row level security;

-- Todos los usuarios de ProDo las ven; cada quien escribe y borra solo las suyas
create policy "ver recomendaciones" on prodo.recomendaciones
  for select to authenticated using (true);
create policy "crear mis recomendaciones" on prodo.recomendaciones
  for insert to authenticated with check (usuario_id = auth.uid());
create policy "borrar mis recomendaciones" on prodo.recomendaciones
  for delete to authenticated using (usuario_id = auth.uid());

grant select, insert, delete on prodo.recomendaciones to authenticated;

-- ============================================================================
-- 20261219000100_recordatorios_duracion.sql
-- ============================================================================
-- Recordatorios como en Samsung Reminder: además de cada cuánto se repiten, cuánto dura la repetición.
--   Siempre (las dos columnas en null), un número de veces (repetir_veces) o hasta una fecha (repetir_hasta).
-- "sonado" cuenta cuántas veces ya sonó; vuelve a 0 si se cambia la hora a mano.
-- Desde aquí también se permite repetir cada 1 minuto (el job corre cada minuto).

alter table prodo.recordatorios
  add column if not exists repetir_veces smallint check (repetir_veces between 1 and 999),
  add column if not exists repetir_hasta timestamptz,
  add column if not exists sonado smallint not null default 0;

comment on column prodo.recordatorios.repetir_veces is 'Cuántas veces suena en total (null = sin límite)';
comment on column prodo.recordatorios.repetir_hasta is 'No suena después de esta fecha (null = sin límite)';
comment on column prodo.recordatorios.sonado is 'Cuántas veces ya sonó';

-- Si cambia la hora (a mano), vuelve a sonar y se reinicia la cuenta.
-- El job sí cambia la hora y la cuenta a la vez: en ese caso la cuenta se respeta.
create or replace function prodo.rearmar_recordatorio() returns trigger
language plpgsql set search_path = prodo, public as $$
begin
  if new.cuando is distinct from old.cuando then
    new.enviado := false;
    if new.sonado = old.sonado then
      new.sonado := 0;
    end if;
  end if;
  return new;
end; $$;

create or replace function prodo.enviar_recordatorios() returns void
language plpgsql security definer set search_path = prodo, public as $$
begin
  -- 1) Aviso de la tarea, para todos los que la ven (igual que antes)
  with pendientes as (
    update tareas set recordatorio_enviado = true
    where recordatorio <= now() and not recordatorio_enviado and not completada
    returning id, titulo, fecha_limite
  )
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
  select u.uid, 'recordatorio', 'Recordatorio: ' || p.titulo,
         case when p.fecha_limite is not null
              then 'Vence ' || to_char(p.fecha_limite at time zone pf.zona_horaria, 'DD/MM HH12:MI AM')
              else 'Tienes esta tarea pendiente' end,
         '/tareas/' || p.id, p.id
  from pendientes p
  cross join lateral usuarios_de_tarea(p.id) as u(uid)
  join perfiles pf on pf.id = u.uid and pf.notif_recordatorios;

  -- 2) Recordatorios personales. Los que se repiten avanzan a su próxima vez mientras
  --    no se complete la tarea, no se acaben las veces y no pase la fecha "hasta".
  with vencidos as (
    select r.id, r.usuario_id, r.repetir, r.repetir_cada, r.cuando, r.repetir_veces,
           r.repetir_hasta, r.sonado, t.id as tarea_id, t.titulo, t.fecha_limite, t.completada,
           pf.zona_horaria, pf.notif_recordatorios,
           case when r.repetir is not null
                then siguiente_repeticion(r.cuando, r.repetir, r.repetir_cada, pf.zona_horaria)
           end as siguiente
    from recordatorios r
    join tareas t on t.id = r.tarea_id
    join perfiles pf on pf.id = r.usuario_id
    where r.cuando <= now() and not r.enviado
    for update of r skip locked
  ),
  decididos as (
    select v.*,
           (v.repetir is not null and not v.completada
            and (v.repetir_veces is null or v.sonado + 1 < v.repetir_veces)
            and (v.repetir_hasta is null or v.siguiente <= v.repetir_hasta)) as sigue
    from vencidos v
  ),
  avanzados as (
    update recordatorios r
    set sonado  = least(r.sonado + 1, 32767),
        cuando  = case when d.sigue then d.siguiente else r.cuando end,
        enviado = not d.sigue
    from decididos d
    where r.id = d.id
    returning r.id
  )
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
  select d.usuario_id, 'recordatorio', 'Recordatorio: ' || d.titulo,
         case when d.fecha_limite is not null
              then 'Vence ' || to_char(d.fecha_limite at time zone d.zona_horaria, 'DD/MM HH12:MI AM')
              else 'Tienes esta tarea pendiente' end,
         '/tareas/' || d.tarea_id, d.tarea_id
  from decididos d
  join avanzados a on a.id = d.id
  where not d.completada and d.notif_recordatorios;
end; $$;

-- ============================================================================
-- 20261221000000_completada_por.sql
-- ============================================================================
-- Tareas compartidas: quién la completó y aviso a los demás.
-- 1) tareas.completada_por / completada_en se llenan solos al marcarla hecha (y se limpian al reabrirla).
-- 2) Nuevo tipo de notificación 'completada': cuando alguien completa una tarea compartida, se avisa
--    al resto de personas con acceso que tengan activado notif_compartidos.
-- 3) Las tareas que se repiten copian sus compartidos directos a la siguiente (sin volver a avisar).

alter table prodo.tareas
  add column if not exists completada_por uuid references auth.users(id) on delete set null,
  add column if not exists completada_en  timestamptz;

comment on column prodo.tareas.completada_por is 'Quién marcó la tarea como completada (lo llena un trigger).';

create or replace function prodo.tareas_marcar_completada() returns trigger
language plpgsql set search_path = prodo, public as $$
begin
  if new.completada and not coalesce(old.completada, false) then
    new.completada_por := coalesce(auth.uid(), new.completada_por);
    new.completada_en  := now();
  elsif not new.completada then
    new.completada_por := null;
    new.completada_en  := null;
  end if;
  return new;
end; $$;

drop trigger if exists tareas_marcar_completada on prodo.tareas;
create trigger tareas_marcar_completada
before update of completada on prodo.tareas
for each row execute function prodo.tareas_marcar_completada();

-- Notificación 'completada'
alter table prodo.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table prodo.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('compartido', 'recordatorio', 'asignada', 'completada'));

create or replace function prodo.notificar_completada() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  quien text;
begin
  if auth.uid() is null then
    return null;
  end if;
  select coalesce(nombre, correo) into quien from perfiles where id = auth.uid();
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
  select u.uid, 'completada',
         coalesce(quien, 'Alguien') || ' completó "' || new.titulo || '"',
         'Una tarea compartida contigo quedó lista',
         '/tareas/' || new.id, new.id
  from usuarios_de_tarea(new.id) as u(uid)
  join perfiles p on p.id = u.uid and p.notif_compartidos
  where u.uid <> auth.uid();
  return null;
end; $$;

drop trigger if exists tareas_notificar_completada on prodo.tareas;
create trigger tareas_notificar_completada
after update of completada on prodo.tareas
for each row when (new.completada and not old.completada)
execute function prodo.notificar_completada();

-- La vista "Asignadas a mí" fija sus columnas al crearse: se recrea con las nuevas
create or replace view prodo.mis_asignadas with (security_invoker = true) as
  select * from prodo.tareas where asignado_a = auth.uid() and not completada;

-- Repeticiones: copiar los compartidos directos ------------------------------------------
create or replace function prodo.notificar_compartido() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  quien  text;
  que    text;
begin
  -- Copias automáticas (tarea que se repite): sin aviso
  if coalesce(current_setting('prodo.sin_aviso_compartido', true), '') = '1' then
    return new;
  end if;
  if not exists (select 1 from perfiles where id = new.usuario_id and notif_compartidos) then
    return new;
  end if;
  select coalesce(nombre, correo) into quien from perfiles where id = auth.uid();
  if new.grupo_id is not null then
    select nombre into que from grupos where id = new.grupo_id;
  else
    select titulo into que from tareas where id = new.tarea_id;
  end if;
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id, grupo_id)
  values (
    new.usuario_id, 'compartido',
    coalesce(quien, 'Alguien') || ' te compartió "' || que || '"',
    case new.rol when 'editor' then 'Puedes verlo y editarlo' else 'Puedes verlo' end,
    case when new.grupo_id is not null then '/grupos/' || new.grupo_id else '/tareas/' || new.tarea_id end,
    new.tarea_id, new.grupo_id
  );
  return new;
end; $$;

create or replace function prodo.repetir_tarea() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  zona text;
  base timestamptz;
  siguiente timestamptz;
  nuevo uuid := gen_random_uuid();
begin
  if new.repetir is null or new.repeticion_creada then
    return new;
  end if;
  select coalesce(p.zona_horaria, 'America/Panama') into zona from perfiles p where p.id = new.dueno_id;
  zona := coalesce(zona, 'America/Panama');
  -- Sin fecha límite: se toma hoy a las 23:59 (hora local del dueño)
  base := coalesce(new.fecha_limite, (date_trunc('day', now() at time zone zona) + interval '23 hours 59 minutes') at time zone zona);
  siguiente := siguiente_repeticion(base, new.repetir, new.repetir_cada, zona);

  insert into tareas (id, dueno_id, grupo_id, titulo, color, fecha_limite, recordatorio, posicion,
                      creada_por_ia, repetir, repetir_cada)
  values (nuevo, new.dueno_id, new.grupo_id, new.titulo, new.color, siguiente,
          case when new.recordatorio is not null and new.fecha_limite is not null
               then siguiente - (new.fecha_limite - new.recordatorio) end,
          new.posicion, new.creada_por_ia, new.repetir, new.repetir_cada);

  insert into bloques (tarea_id, tipo, contenido, marcado, color, nivel, posicion)
  select nuevo, b.tipo, b.contenido, false, b.color, b.nivel, b.posicion
  from bloques b where b.tarea_id = new.id;

  insert into tarea_etiquetas (tarea_id, etiqueta_id)
  select nuevo, te.etiqueta_id from tarea_etiquetas te where te.tarea_id = new.id;

  -- Los compartidos directos pasan a la siguiente, sin volver a avisar a esas personas
  perform set_config('prodo.sin_aviso_compartido', '1', true);
  insert into compartidos (tarea_id, usuario_id, rol)
  select nuevo, c.usuario_id, c.rol from compartidos c where c.tarea_id = new.id
  on conflict do nothing;
  perform set_config('prodo.sin_aviso_compartido', '', true);

  -- La asignación solo se copia si esa persona tiene acceso a la tarea nueva (vía el grupo o un compartido)
  if new.asignado_a is not null
     and exists (select 1 from usuarios_de_tarea(nuevo) as u(uid) where u.uid = new.asignado_a) then
    update tareas set asignado_a = new.asignado_a where id = nuevo;
  end if;

  new.repeticion_creada := true;
  return new;
end; $$;

-- ============================================================================
-- 20261222000000_avatares.sql
-- ============================================================================
-- Avatares: cada persona elige cómo se la ve en ProDo (perfiles.avatar). Valor:
--   null                      → iniciales sobre su color (lo de siempre)
--   "personaje:<id>"          → uno de los personajes que trae la app
--   "icono:<icono>:<color>"   → un icono sobre un color de la paleta
--   URL https                 → foto subida al bucket prodo-avatares
-- Lo ven todos los usuarios con sesión (la política "ver perfiles" ya lo permite).
alter table prodo.perfiles
  add column if not exists avatar text check (avatar is null or length(avatar) <= 500);

-- Fotos: bucket público (los avatares se ven en tareas compartidas y quedan en la caché del
-- navegador). Cada persona sube, lista y borra solo en su carpeta: <usuario_id>/<archivo>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prodo-avatares', 'prodo-avatares', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "prodo-avatares: subir en su carpeta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'prodo-avatares' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prodo-avatares: ver su carpeta" on storage.objects
  for select to authenticated
  using (bucket_id = 'prodo-avatares' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prodo-avatares: borrar en su carpeta" on storage.objects
  for delete to authenticated
  using (bucket_id = 'prodo-avatares' and (storage.foldername(name))[1] = auth.uid()::text);

-- Entrar con nombre de usuario además del correo (2026-12-23).
-- Supabase Auth solo acepta correo, así que antes de iniciar sesión hay que traducir el @usuario.
-- El correo se entrega únicamente si la contraseña es correcta, para que nadie pueda averiguar
-- correos a partir de usuarios. Máximo 10 fallos cada 15 minutos por usuario.

create table if not exists prodo.intentos_entrada (
  usuario text not null,
  en      timestamptz not null default now()
);
create index if not exists intentos_entrada_usuario on prodo.intentos_entrada (usuario, en);

-- Solo la usa la función de abajo: sin políticas ni permisos para los clientes
alter table prodo.intentos_entrada enable row level security;
revoke all on prodo.intentos_entrada from anon, authenticated;

create or replace function prodo.correo_para_entrar(p_usuario text, p_contrasena text)
returns text
language plpgsql security definer set search_path = prodo, public as $$
declare
  v_usuario text := lower(ltrim(btrim(coalesce(p_usuario, '')), '@'));
  v_correo  text;
begin
  if v_usuario !~ '^[a-z0-9_.]{3,30}$' then return null; end if;

  -- De a uno por usuario, para que varias peticiones a la vez no se salten el límite
  perform pg_advisory_xact_lock(hashtext('prodo-entrar:' || v_usuario));
  delete from prodo.intentos_entrada where en < now() - interval '15 minutes';
  if (select count(*) from prodo.intentos_entrada i where i.usuario = v_usuario) >= 10 then
    raise exception 'Demasiados intentos. Espera unos minutos o entra con tu correo.';
  end if;

  select u.email into v_correo
  from prodo.perfiles p
  join auth.users u on u.id = p.id
  where p.usuario = v_usuario
    and case when u.encrypted_password like '$2%'
             then u.encrypted_password = extensions.crypt(p_contrasena, u.encrypted_password)
             else false end;

  -- Devolver null (sin error) deja guardado el intento fallido
  if v_correo is null then
    insert into prodo.intentos_entrada (usuario) values (v_usuario);
  end if;
  return v_correo;
end; $$;

revoke execute on function prodo.correo_para_entrar(text, text) from public;
grant execute on function prodo.correo_para_entrar(text, text) to anon, authenticated;

-- Cuentas vinculadas (2026-12-28): una persona puede actuar en la cuenta de otra desde el MCP.
--   acceso_id = quien accede (genera el código); cuenta_id = la dueña de la cuenta (lo acepta).
-- La cuenta efectiva la resuelve la base con prodo.uid(): sin la cabecera x-prodo-actuacion es
-- auth.uid(); con ella, la cuenta vinculada (si la actuación es válida) o un error. No usa claves
-- elevadas: las mismas políticas de siempre se evalúan para la cuenta en la que se actúa.
-- Reversa: supabase/reversa/20261228000000_cuentas_vinculadas.sql

set search_path = prodo, public, extensions;

-- ---------- 1) Tablas (sin acceso directo de los clientes: todo pasa por las funciones) ----------
create table cuenta_alias (
  usuario_id uuid primary key references auth.users(id) on delete cascade,
  alias      text not null check (char_length(alias) between 1 and 30 and alias = btrim(alias))
);

create table vinculos (
  id        uuid primary key default gen_random_uuid(),
  acceso_id uuid not null references auth.users(id) on delete cascade,
  cuenta_id uuid not null references auth.users(id) on delete cascade,
  -- Nombre que le pone quien accede; null = el que eligió la dueña
  alias     text check (char_length(alias) between 1 and 30 and alias = btrim(alias)),
  creado_en timestamptz not null default now(),
  unique (acceso_id, cuenta_id),
  check (acceso_id <> cuenta_id)
);
create index vinculos_cuenta on vinculos (cuenta_id);

create table codigos_vinculo (
  id          uuid primary key default gen_random_uuid(),
  acceso_id   uuid not null references auth.users(id) on delete cascade,
  codigo_hash text not null unique,      -- sha256 del código; el código no se guarda
  creado_en   timestamptz not null default now(),
  vence_en    timestamptz not null default now() + interval '10 minutes',
  usado_en    timestamptz
);
create index codigos_vinculo_acceso on codigos_vinculo (acceso_id);

-- Códigos fallidos por persona, para limitar los intentos
create table intentos_codigo (
  usuario_id uuid not null references auth.users(id) on delete cascade,
  en         timestamptz not null default now()
);
create index intentos_codigo_usuario on intentos_codigo (usuario_id, en);

-- Registro de actuaciones en cuentas ajenas. No se borra al desvincular.
-- "herramienta" es lo que declara quien llama a abrir_actuacion (el servidor MCP): la base no puede
-- comprobar que las consultas hechas con esa actuación correspondan a esa herramienta.
create table actuaciones (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid not null references auth.users(id) on delete cascade,
  cuenta_id   uuid not null references auth.users(id) on delete cascade,
  herramienta text not null check (char_length(herramienta) between 1 and 100),
  creado_en   timestamptz not null default now()
);
create index actuaciones_cuenta on actuaciones (cuenta_id, creado_en desc);

alter table cuenta_alias    enable row level security;
alter table vinculos        enable row level security;
alter table codigos_vinculo enable row level security;
alter table intentos_codigo enable row level security;
alter table actuaciones     enable row level security;
revoke all on cuenta_alias, vinculos, codigos_vinculo, intentos_codigo, actuaciones from anon, authenticated;

-- ---------- 2) La cuenta efectiva ----------
create function prodo.uid() returns uuid
language plpgsql stable security definer set search_path = prodo, public as $$
declare
  v_cabecera text := nullif(current_setting('request.headers', true), '')::json ->> 'x-prodo-actuacion';
  v_cuenta   uuid;
begin
  if v_cabecera is null then
    return auth.uid();
  end if;
  -- Con cabecera: o es una actuación válida o es un error. Nunca se cae a la cuenta propia.
  if v_cabecera ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and (auth.jwt() ->> 'client_id') is not null then
    select a.cuenta_id into v_cuenta
    from actuaciones a
    join vinculos v on v.acceso_id = a.actor_id and v.cuenta_id = a.cuenta_id
    where a.id = v_cabecera::uuid
      and a.actor_id = auth.uid()
      and a.creado_en > now() - interval '60 seconds'
      and a.creado_en >= v.creado_en;   -- desvincular y volver a vincular no revive actuaciones
  end if;
  if v_cuenta is null then
    raise exception 'La actuación en otra cuenta no es válida o venció' using errcode = '42501';
  end if;
  return v_cuenta;
end; $$;

-- ---------- 3) Funciones internas ----------
-- Vincular, desvincular y los alias solo desde la sesión propia en la app (no desde el MCP)
create function prodo._exigir_sesion_propia() returns uuid
language plpgsql stable set search_path = prodo, public as $$
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para continuar' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'client_id') is not null
     or (nullif(current_setting('request.headers', true), '')::json ->> 'x-prodo-actuacion') is not null then
    raise exception 'Esto solo se puede hacer desde la app de ProDo' using errcode = '42501';
  end if;
  return auth.uid();
end; $$;

-- Alias de una cuenta: el que eligió o, si no, su usuario, primer nombre o correo
create function prodo._alias_de(p_usuario uuid) returns text
language sql stable security definer set search_path = prodo, public as $$
  select coalesce(
    (select alias from cuenta_alias where usuario_id = p_usuario),
    (select btrim(left(coalesce(
              nullif(p.usuario, ''),
              nullif(split_part(btrim(p.nombre), ' ', 1), ''),
              nullif(split_part(p.correo, '@', 1), '')
            ), 30))
     from perfiles p where p.id = p_usuario),
    (select btrim(left(split_part(u.email, '@', 1), 30)) from auth.users u where u.id = p_usuario),
    'cuenta'
  )
$$;

-- Deja fijo el alias para que un cambio de nombre en el perfil no lo cambie
create function prodo._asegurar_alias(p_usuario uuid) returns void
language sql security definer set search_path = prodo, public as $$
  insert into cuenta_alias (usuario_id, alias) values (p_usuario, _alias_de(p_usuario))
  on conflict (usuario_id) do nothing
$$;

-- ¿p_quien ya ve ese alias (el propio o el de una cuenta a la que accede)?
create function prodo._alias_ocupado(
  p_quien uuid, p_alias text, p_sin_vinculo uuid default null, p_sin_propia boolean default false
) returns boolean
language sql stable security definer set search_path = prodo, public as $$
  select (not p_sin_propia and lower(_alias_de(p_quien)) = lower(p_alias))
      or exists (
        select 1 from vinculos v
        where v.acceso_id = p_quien
          and v.id is distinct from p_sin_vinculo
          and lower(coalesce(v.alias, _alias_de(v.cuenta_id))) = lower(p_alias)
      )
$$;

create function prodo._alias_valido(p_alias text) returns text
language plpgsql immutable set search_path = prodo, public as $$
declare
  v text := btrim(coalesce(p_alias, ''));
begin
  if char_length(v) not between 1 and 30 or v ~ '[[:cntrl:]]' then
    raise exception 'El alias debe tener entre 1 y 30 caracteres';
  end if;
  return v;
end; $$;

-- Id del código vigente, o null. Cuenta los fallos (por eso las funciones devuelven vacío en vez
-- de lanzar error: un error desharía el registro del intento).
create function prodo._buscar_codigo(p_codigo text) returns uuid
language plpgsql security definer set search_path = prodo, public as $$
declare
  v_yo     uuid := auth.uid();
  v_codigo text := upper(regexp_replace(coalesce(p_codigo, ''), '[^a-zA-Z0-9]', '', 'g'));
  v_id     uuid;
begin
  perform pg_advisory_xact_lock(hashtext('prodo-codigo:' || v_yo));
  delete from intentos_codigo where en < now() - interval '15 minutes';
  if (select count(*) from intentos_codigo where usuario_id = v_yo) >= 10 then
    raise exception 'Demasiados intentos. Espera unos minutos.';
  end if;

  select id into v_id from codigos_vinculo
  where codigo_hash = encode(sha256(convert_to(v_codigo, 'UTF8')), 'hex')
    and usado_en is null and vence_en > now()
  for update;

  if v_id is null then
    insert into intentos_codigo (usuario_id) values (v_yo);
  end if;
  return v_id;
end; $$;

-- ---------- 4) Vincular y administrar (solo desde la app) ----------
create function prodo.crear_codigo_vinculo()
returns table (codigo text, vence_en timestamptz)
language plpgsql security definer set search_path = prodo, public, extensions as $$
#variable_conflict use_column
declare
  v_yo     uuid := _exigir_sesion_propia();
  -- 32 símbolos sin los que se confunden (0/O, 1/I): 60 bits en 12 caracteres. No depende del
  -- límite de intentos, que se puede esquivar haciendo que la API deshaga la transacción.
  v_letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes  bytea := gen_random_bytes(12);
  v_codigo text := '';
  v_vence  timestamptz := now() + interval '10 minutes';
begin
  for i in 0..11 loop
    v_codigo := v_codigo || substr(v_letras, get_byte(v_bytes, i) % 32 + 1, 1);
  end loop;
  -- Un solo código vigente por persona
  delete from codigos_vinculo c where c.acceso_id = v_yo or c.vence_en < now() - interval '1 day';
  insert into codigos_vinculo (acceso_id, codigo_hash, vence_en)
  values (v_yo, encode(sha256(convert_to(v_codigo, 'UTF8')), 'hex'), v_vence);
  return query select v_codigo, v_vence;
end; $$;

create function prodo.ver_codigo_vinculo(p_codigo text)
returns table (nombre text, correo text, usuario text)
language plpgsql security definer set search_path = prodo, public as $$
#variable_conflict use_column
declare
  v_yo     uuid := _exigir_sesion_propia();
  v_id     uuid := _buscar_codigo(p_codigo);
  v_acceso uuid;
begin
  if v_id is null then
    return;
  end if;
  select c.acceso_id into v_acceso from codigos_vinculo c where c.id = v_id;
  if v_acceso = v_yo then
    raise exception 'Ese código es tuyo: ingrésalo desde la cuenta a la que quieres acceder';
  end if;
  return query
    select p.nombre, coalesce(p.correo, u.email::text), p.usuario
    from auth.users u left join perfiles p on p.id = u.id
    where u.id = v_acceso;
end; $$;

create function prodo.aceptar_codigo_vinculo(p_codigo text) returns uuid
language plpgsql security definer set search_path = prodo, public as $$
declare
  v_yo     uuid := _exigir_sesion_propia();
  v_id     uuid := _buscar_codigo(p_codigo);
  v_acceso uuid;
  v_vinculo uuid;
  v_base   text;
  v_alias  text;
  n        int := 1;
begin
  if v_id is null then
    return null;
  end if;
  select acceso_id into v_acceso from codigos_vinculo where id = v_id;
  if v_acceso = v_yo then
    raise exception 'No puedes vincular tu propia cuenta';
  end if;

  perform pg_advisory_xact_lock(hashtext('prodo-alias'));
  update codigos_vinculo set usado_en = now() where id = v_id;

  select id into v_vinculo from vinculos where acceso_id = v_acceso and cuenta_id = v_yo;
  if v_vinculo is not null then
    return v_vinculo;
  end if;

  perform _asegurar_alias(v_acceso);
  perform _asegurar_alias(v_yo);
  -- Si quien accede ya usa ese nombre, se le agrega un número (puede cambiarlo)
  v_base := _alias_de(v_yo);
  v_alias := v_base;
  while _alias_ocupado(v_acceso, v_alias) loop
    n := n + 1;
    v_alias := btrim(left(v_base, 26)) || ' ' || n;
  end loop;

  insert into vinculos (acceso_id, cuenta_id, alias)
  values (v_acceso, v_yo, nullif(v_alias, v_base))
  returning id into v_vinculo;
  return v_vinculo;
end; $$;

create function prodo.desvincular_cuenta(p_vinculo uuid) returns void
language plpgsql security definer set search_path = prodo, public as $$
declare
  v_yo uuid := _exigir_sesion_propia();
begin
  delete from vinculos where id = p_vinculo and v_yo in (acceso_id, cuenta_id);
  if not found then
    raise exception 'Ese vínculo no existe';
  end if;
end; $$;

create function prodo.mi_alias() returns text
language plpgsql stable security definer set search_path = prodo, public as $$
begin
  return _alias_de(_exigir_sesion_propia());
end; $$;

create function prodo.poner_alias(p_alias text) returns void
language plpgsql security definer set search_path = prodo, public as $$
declare
  v_yo    uuid := _exigir_sesion_propia();
  v_alias text := _alias_valido(p_alias);
begin
  perform pg_advisory_xact_lock(hashtext('prodo-alias'));
  if _alias_ocupado(v_yo, v_alias, null, true) then
    raise exception 'Ya usas ese alias para una cuenta vinculada';
  end if;
  -- Quienes me ven con mi propio alias tampoco pueden quedar con dos iguales
  if exists (
    select 1 from vinculos v
    where v.cuenta_id = v_yo and v.alias is null and _alias_ocupado(v.acceso_id, v_alias, v.id)
  ) then
    raise exception 'Ese alias no está disponible: elige otro';
  end if;
  insert into cuenta_alias (usuario_id, alias) values (v_yo, v_alias)
  on conflict (usuario_id) do update set alias = excluded.alias;
end; $$;

create function prodo.renombrar_cuenta(p_vinculo uuid, p_alias text) returns void
language plpgsql security definer set search_path = prodo, public as $$
declare
  v_yo     uuid := _exigir_sesion_propia();
  v_cuenta uuid;
  v_alias  text;
begin
  perform pg_advisory_xact_lock(hashtext('prodo-alias'));
  select cuenta_id into v_cuenta from vinculos where id = p_vinculo and acceso_id = v_yo;
  if v_cuenta is null then
    raise exception 'Ese vínculo no existe';
  end if;
  if p_alias is not null then
    v_alias := _alias_valido(p_alias);
  end if;
  if _alias_ocupado(v_yo, coalesce(v_alias, _alias_de(v_cuenta)), p_vinculo) then
    raise exception 'Ya usas ese alias para otra cuenta';
  end if;
  update vinculos set alias = v_alias where id = p_vinculo;
end; $$;

-- ---------- 5) Consultas ----------
-- cuenta_id, nombre, correo, usuario y avatar son siempre de la OTRA persona
create function prodo.mis_vinculos()
returns table (vinculo_id uuid, direccion text, cuenta_id uuid, nombre text, correo text,
               usuario text, avatar text, alias text, creado_en timestamptz)
language sql stable security definer set search_path = prodo, public as $$
  select v.id,
         case when v.acceso_id = auth.uid() then 'accedo' else 'me_acceden' end,
         o.id, p.nombre, coalesce(p.correo, u.email::text), p.usuario, p.avatar,
         case when v.acceso_id = auth.uid() then coalesce(v.alias, _alias_de(o.id)) else _alias_de(o.id) end,
         v.creado_en
  from vinculos v
  cross join lateral (
    select case when v.acceso_id = auth.uid() then v.cuenta_id else v.acceso_id end as id
  ) o
  join auth.users u on u.id = o.id
  left join perfiles p on p.id = o.id
  where auth.uid() in (v.acceso_id, v.cuenta_id)
  order by v.creado_en
$$;

create function prodo.actividad_en_mi_cuenta(p_limite int default 50)
returns table (en timestamptz, actor_nombre text, herramienta text)
language sql stable security definer set search_path = prodo, public as $$
  select a.creado_en, coalesce(p.nombre, p.correo, u.email::text), a.herramienta
  from actuaciones a
  join auth.users u on u.id = a.actor_id
  left join perfiles p on p.id = a.actor_id
  where a.cuenta_id = auth.uid()
  order by a.creado_en desc
  limit least(greatest(coalesce(p_limite, 50), 1), 200)
$$;

-- ---------- 6) Lo que usa el MCP ----------
create function prodo.cuentas_mcp()
returns table (alias text, propia boolean)
language sql stable security definer set search_path = prodo, public as $$
  select c.alias, c.propia
  from (
    select _alias_de(auth.uid()) as alias, true as propia, null::timestamptz as en
    where auth.uid() is not null
    union all
    select coalesce(v.alias, _alias_de(v.cuenta_id)), false, v.creado_en
    from vinculos v where v.acceso_id = auth.uid()
  ) c
  order by c.propia desc, c.en
$$;

-- Devuelve null si el alias es el propio; si es de una cuenta vinculada, registra la actuación y
-- devuelve su id (va en la cabecera x-prodo-actuacion, vale 60 segundos).
-- El nombre de la herramienta lo declara quien llama: es informativo, no un permiso.
create function prodo.abrir_actuacion(p_alias text, p_herramienta text) returns uuid
language plpgsql security definer set search_path = prodo, public as $$
declare
  v_yo      uuid := auth.uid();
  v_alias   text := lower(btrim(coalesce(p_alias, '')));
  v_cuentas uuid[];
  v_id      uuid;
begin
  if v_yo is null then
    raise exception 'Inicia sesión para continuar' using errcode = '42501';
  end if;
  if (nullif(current_setting('request.headers', true), '')::json ->> 'x-prodo-actuacion') is not null then
    raise exception 'No se puede abrir una actuación desde otra' using errcode = '42501';
  end if;

  select array_agg(v.cuenta_id) into v_cuentas
  from vinculos v
  where v.acceso_id = v_yo and lower(coalesce(v.alias, _alias_de(v.cuenta_id))) = v_alias;

  if lower(_alias_de(v_yo)) = v_alias and v_cuentas is null then
    return null;
  end if;
  if v_cuentas is null then
    raise exception 'No hay ninguna cuenta con el alias "%"', p_alias using errcode = '42501';
  end if;
  if array_length(v_cuentas, 1) > 1 or lower(_alias_de(v_yo)) = v_alias then
    raise exception 'El alias "%" es ambiguo: cámbialo en Ajustes', p_alias using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'client_id') is null then
    raise exception 'Actuar en otra cuenta solo se permite desde el conector (MCP)' using errcode = '42501';
  end if;

  insert into actuaciones (actor_id, cuenta_id, herramienta)
  values (v_yo, v_cuentas[1], left(coalesce(nullif(btrim(p_herramienta), ''), 'desconocida'), 100))
  returning id into v_id;
  return v_id;
end; $$;

-- Permisos: las internas no se llaman desde la API
revoke execute on function
  prodo._exigir_sesion_propia(), prodo._alias_de(uuid), prodo._asegurar_alias(uuid),
  prodo._alias_ocupado(uuid, text, uuid, boolean), prodo._alias_valido(text), prodo._buscar_codigo(text)
  from public, anon, authenticated, service_role;
revoke execute on function
  prodo.crear_codigo_vinculo(), prodo.ver_codigo_vinculo(text), prodo.aceptar_codigo_vinculo(text),
  prodo.desvincular_cuenta(uuid), prodo.mi_alias(), prodo.poner_alias(text), prodo.renombrar_cuenta(uuid, text),
  prodo.mis_vinculos(), prodo.actividad_en_mi_cuenta(int), prodo.cuentas_mcp(), prodo.abrir_actuacion(text, text)
  from public, anon;
grant execute on function
  prodo.crear_codigo_vinculo(), prodo.ver_codigo_vinculo(text), prodo.aceptar_codigo_vinculo(text),
  prodo.desvincular_cuenta(uuid), prodo.mi_alias(), prodo.poner_alias(text), prodo.renombrar_cuenta(uuid, text),
  prodo.mis_vinculos(), prodo.actividad_en_mi_cuenta(int), prodo.cuentas_mcp(), prodo.abrir_actuacion(text, text)
  to authenticated, service_role;
grant execute on function prodo.uid() to anon, authenticated, service_role;

-- ---------- 7) auth.uid() -> prodo.uid() en funciones, vista y valores por defecto ----------
create or replace function rol_en_grupo(p_grupo uuid) returns text
language sql stable security definer set search_path = prodo, public as $$
  with recursive cadena as (
    select id, padre_id, dueno_id from grupos where id = p_grupo
    union all
    select g.id, g.padre_id, g.dueno_id from grupos g join cadena c on g.id = c.padre_id
  )
  select case
    when exists (select 1 from cadena where dueno_id = prodo.uid()) then 'dueno'
    when exists (select 1 from compartidos s join cadena c on s.grupo_id = c.id
                 where s.usuario_id = prodo.uid() and s.rol = 'editor') then 'editor'
    when exists (select 1 from compartidos s join cadena c on s.grupo_id = c.id
                 where s.usuario_id = prodo.uid()) then 'lector'
  end
$$;

create or replace function rol_en_tarea(p_tarea uuid) returns text
language sql stable security definer set search_path = prodo, public as $$
  select case
    when t.dueno_id = prodo.uid() then 'dueno'
    when exists (select 1 from compartidos c where c.tarea_id = t.id and c.usuario_id = prodo.uid() and c.rol = 'editor')
      or rol_en_grupo(t.grupo_id) in ('dueno', 'editor') then 'editor'
    when exists (select 1 from compartidos c where c.tarea_id = t.id and c.usuario_id = prodo.uid())
      or rol_en_grupo(t.grupo_id) = 'lector' then 'lector'
  end
  from tareas t where t.id = p_tarea
$$;

create or replace function notificar_compartido() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  quien  text;
  que    text;
begin
  -- Copias automáticas (tarea que se repite): sin aviso
  if coalesce(current_setting('prodo.sin_aviso_compartido', true), '') = '1' then
    return new;
  end if;
  if not exists (select 1 from perfiles where id = new.usuario_id and notif_compartidos) then
    return new;
  end if;
  select coalesce(nombre, correo) into quien from perfiles where id = prodo.uid();
  if new.grupo_id is not null then
    select nombre into que from grupos where id = new.grupo_id;
  else
    select titulo into que from tareas where id = new.tarea_id;
  end if;
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id, grupo_id)
  values (
    new.usuario_id, 'compartido',
    coalesce(quien, 'Alguien') || ' te compartió "' || que || '"',
    case new.rol when 'editor' then 'Puedes verlo y editarlo' else 'Puedes verlo' end,
    case when new.grupo_id is not null then '/grupos/' || new.grupo_id else '/tareas/' || new.tarea_id end,
    new.tarea_id, new.grupo_id
  );
  return new;
end; $$;

create or replace function validar_y_notificar_asignacion() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  quien text;
begin
  if new.asignado_a is null or new.asignado_a is not distinct from old.asignado_a then
    return new;
  end if;
  if new.asignado_a <> new.dueno_id
     and not exists (select 1 from usuarios_de_tarea(new.id) u where u = new.asignado_a)
     and tg_op = 'UPDATE' then
    raise exception 'Esa persona no tiene acceso a esta tarea';
  end if;
  if new.asignado_a <> coalesce(prodo.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
     and exists (select 1 from perfiles where id = new.asignado_a and notif_asignaciones) then
    select coalesce(nombre, correo) into quien from perfiles where id = prodo.uid();
    insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
    values (new.asignado_a, 'asignada',
            coalesce(quien, 'Alguien') || ' te asignó "' || new.titulo || '"',
            case when new.fecha_limite is not null then 'Tiene fecha límite' else null end,
            '/tareas/' || new.id, new.id);
  end if;
  return new;
end; $$;

create or replace function notificar_asignacion_nueva() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  quien text;
begin
  if new.asignado_a is null or new.asignado_a = prodo.uid() then return null; end if;
  if not exists (select 1 from usuarios_de_tarea(new.id) u where u = new.asignado_a) then
    raise exception 'Esa persona no tiene acceso a esta tarea';
  end if;
  if exists (select 1 from perfiles where id = new.asignado_a and notif_asignaciones) then
    select coalesce(nombre, correo) into quien from perfiles where id = prodo.uid();
    insert into notificaciones (usuario_id, tipo, titulo, url, tarea_id)
    values (new.asignado_a, 'asignada',
            coalesce(quien, 'Alguien') || ' te asignó "' || new.titulo || '"',
            '/tareas/' || new.id, new.id);
  end if;
  return null;
end; $$;

create or replace function tareas_marcar_completada() returns trigger
language plpgsql set search_path = prodo, public as $$
begin
  if new.completada and not coalesce(old.completada, false) then
    new.completada_por := coalesce(prodo.uid(), new.completada_por);
    new.completada_en  := now();
  elsif not new.completada then
    new.completada_por := null;
    new.completada_en  := null;
  end if;
  return new;
end; $$;

create or replace function notificar_completada() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  quien text;
begin
  if prodo.uid() is null then
    return null;
  end if;
  select coalesce(nombre, correo) into quien from perfiles where id = prodo.uid();
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
  select u.uid, 'completada',
         coalesce(quien, 'Alguien') || ' completó "' || new.titulo || '"',
         'Una tarea compartida contigo quedó lista',
         '/tareas/' || new.id, new.id
  from usuarios_de_tarea(new.id) as u(uid)
  join perfiles p on p.id = u.uid and p.notif_compartidos
  where u.uid <> prodo.uid();
  return null;
end; $$;

create or replace view mis_asignadas with (security_invoker = true) as
  select * from tareas where asignado_a = prodo.uid() and not completada;

alter table mi_dia          alter column usuario_id set default prodo.uid();
alter table plantillas      alter column dueno_id   set default prodo.uid();
alter table recordatorios   alter column usuario_id set default prodo.uid();
alter table recomendaciones alter column usuario_id set default prodo.uid();

-- ---------- 8) auth.uid() -> prodo.uid() en las políticas ----------
alter policy "ver perfiles" on perfiles using (prodo.uid() is not null);
-- El perfil y los dispositivos solo se tocan desde la cuenta propia: al actuar en otra cuenta no
-- hay herramienta que lo haga, y registrar un dispositivo seguiría recibiendo avisos al desvincular.
alter policy "mi perfil" on perfiles
  using (id = prodo.uid() and prodo.uid() = auth.uid())
  with check (id = prodo.uid() and prodo.uid() = auth.uid());
alter policy "mis dispositivos" on suscripciones_push
  using (usuario_id = prodo.uid() and prodo.uid() = auth.uid())
  with check (usuario_id = prodo.uid() and prodo.uid() = auth.uid());

alter policy "crear grupos" on grupos with check (
  dueno_id = prodo.uid() and (padre_id is null or rol_en_grupo(padre_id) in ('dueno', 'editor'))
);
alter policy "borrar grupos" on grupos using (dueno_id = prodo.uid());

alter policy "crear tareas" on tareas with check (
  dueno_id = prodo.uid() and (grupo_id is null or rol_en_grupo(grupo_id) in ('dueno', 'editor'))
);

alter policy "mis etiquetas" on etiquetas
  using (dueno_id = prodo.uid()) with check (dueno_id = prodo.uid());
alter policy "mis etiquetados" on tarea_etiquetas
  using (exists (select 1 from etiquetas e where e.id = etiqueta_id and e.dueno_id = prodo.uid()))
  with check (
    exists (select 1 from etiquetas e where e.id = etiqueta_id and e.dueno_id = prodo.uid())
    and rol_en_tarea(tarea_id) is not null
  );

alter policy "ver compartidos" on compartidos using (
  usuario_id = prodo.uid()
  or rol_en_grupo(grupo_id) = 'dueno'
  or rol_en_tarea(tarea_id) = 'dueno'
);

alter policy "ver mis notificaciones" on notificaciones using (usuario_id = prodo.uid());
alter policy "marcar leidas" on notificaciones using (usuario_id = prodo.uid());
alter policy "borrar mis notificaciones" on notificaciones using (usuario_id = prodo.uid());

alter policy "ver mi dia" on mi_dia using (usuario_id = prodo.uid());
alter policy "agregar a mi dia" on mi_dia
  with check (usuario_id = prodo.uid() and rol_en_tarea(tarea_id) is not null);
alter policy "cambiar mi dia" on mi_dia
  using (usuario_id = prodo.uid())
  with check (usuario_id = prodo.uid() and rol_en_tarea(tarea_id) is not null);
alter policy "quitar de mi dia" on mi_dia using (usuario_id = prodo.uid());

alter policy "ver mis plantillas" on plantillas using (dueno_id = prodo.uid());
alter policy "crear plantillas" on plantillas with check (dueno_id = prodo.uid());
alter policy "editar mis plantillas" on plantillas
  using (dueno_id = prodo.uid()) with check (dueno_id = prodo.uid());
alter policy "borrar mis plantillas" on plantillas using (dueno_id = prodo.uid());

alter policy "ver mis recordatorios" on recordatorios using (usuario_id = prodo.uid());
alter policy "crear mis recordatorios" on recordatorios
  with check (usuario_id = prodo.uid() and rol_en_tarea(tarea_id) is not null);
alter policy "cambiar mis recordatorios" on recordatorios
  using (usuario_id = prodo.uid())
  with check (usuario_id = prodo.uid() and rol_en_tarea(tarea_id) is not null);
alter policy "borrar mis recordatorios" on recordatorios using (usuario_id = prodo.uid());

alter policy "crear mis recomendaciones" on recomendaciones with check (usuario_id = prodo.uid());
alter policy "borrar mis recomendaciones" on recomendaciones using (usuario_id = prodo.uid());

-- ---------- 9) Mover tareas y listas solo a un destino donde se puede editar ----------
-- Se comprueba al cambiar el destino (no en cada edición): quien edita una tarea suelta compartida
-- puede seguir cambiándole el título aunque no tenga la lista. Sacarla (destino null) no cambia.
create function prodo.validar_destino() returns trigger
language plpgsql set search_path = prodo, public as $$
declare
  v_destino uuid := case tg_table_name when 'tareas' then to_jsonb(new) ->> 'grupo_id'
                                       else to_jsonb(new) ->> 'padre_id' end;
begin
  -- Sin usuario (service role, cron, SQL del panel) no aplica
  if prodo.uid() is not null and coalesce(rol_en_grupo(v_destino), '') not in ('dueno', 'editor') then
    raise exception 'No tienes permiso para mover algo a esa lista o grupo' using errcode = '42501';
  end if;
  return new;
end; $$;

create trigger tareas_validar_destino
before update of grupo_id on tareas
for each row when (new.grupo_id is not null and new.grupo_id is distinct from old.grupo_id)
execute function prodo.validar_destino();

create trigger grupos_validar_destino
before update of padre_id on grupos
for each row when (new.padre_id is not null and new.padre_id is distinct from old.padre_id)
execute function prodo.validar_destino();

-- ---------- 10) Lo que no debe sobrevivir a una desvinculación ----------
-- Desde la cuenta ajena nadie se comparte algo a sí mismo
create function prodo.validar_autocompartido() returns trigger
language plpgsql set search_path = prodo, public as $$
begin
  if new.usuario_id = auth.uid() and prodo.uid() is distinct from auth.uid()
     -- Las repeticiones (repetir_tarea) copian un acceso que ya existía
     and coalesce(current_setting('prodo.sin_aviso_compartido', true), '') <> '1' then
    raise exception 'No puedes compartirte cosas de la cuenta en la que actúas' using errcode = '42501';
  end if;
  return new;
end; $$;

create trigger compartidos_validar_autocompartido
before insert or update on compartidos
for each row execute function prodo.validar_autocompartido();

-- El dueño de una tarea o lista no se cambia desde la API (un editor podía quedarse como dueño)
create function prodo.impedir_cambio_dueno() returns trigger
language plpgsql set search_path = prodo, public as $$
begin
  if auth.uid() is not null then
    raise exception 'No se puede cambiar el dueño' using errcode = '42501';
  end if;
  return new;
end; $$;

create trigger tareas_impedir_cambio_dueno
before update of dueno_id on tareas
for each row when (new.dueno_id is distinct from old.dueno_id)
execute function prodo.impedir_cambio_dueno();

create trigger grupos_impedir_cambio_dueno
before update of dueno_id on grupos
for each row when (new.dueno_id is distinct from old.dueno_id)
execute function prodo.impedir_cambio_dueno();

reset search_path;

-- Apariencia: copia del tema y el acento elegidos (perfiles.apariencia) para clientes externos, como el
-- widget de iPhone. La app sigue pintando desde su localStorage; gana el último cambio. Valor:
--   {"tema": "sistema", "tema_claro": "papel", "tema_oscuro": "bosque", "acento": "lima"}
-- Los ids no se enumeran aquí (un tema nuevo no necesita migración): solo forma y tamaño.
-- Lo ven todos los usuarios con sesión (la política "ver perfiles" ya lo permite).
alter table prodo.perfiles
  add column if not exists apariencia jsonb constraint perfiles_apariencia_forma check (
    case
      when apariencia is null then true
      when jsonb_typeof(apariencia) <> 'object' then false
      else
        apariencia - array['tema', 'tema_claro', 'tema_oscuro', 'acento'] = '{}'::jsonb
        and pg_column_size(apariencia) <= 300
        and not jsonb_path_exists(apariencia, 'strict $.* ? (@.type() != "string" || !(@ like_regex "^[a-z0-9-]{1,30}$"))')
    end
  );

comment on column prodo.perfiles.apariencia is
  'Tema y acento elegidos, para clientes externos (widget). null = todavía sin subir.';

notify pgrst, 'reload schema';

-- El widget lee decenas de veces al día con resumen_widget: esas filas se siguen registrando en
-- actuaciones, pero no salen en "Actividad en mi cuenta" (si no, taparían lo demás). Como el nombre
-- de la herramienta lo declara quien llama, una actuación así queda limitada a solo lectura.

create or replace function prodo.actividad_en_mi_cuenta(p_limite int default 50)
returns table (en timestamptz, actor_nombre text, herramienta text)
language sql stable security definer set search_path = prodo, public as $$
  select a.creado_en, coalesce(p.nombre, p.correo, u.email::text), a.herramienta
  from actuaciones a
  join auth.users u on u.id = a.actor_id
  left join perfiles p on p.id = a.actor_id
  where a.cuenta_id = auth.uid()
    and a.herramienta <> 'resumen_widget'
  order by a.creado_en desc
  limit least(greatest(coalesce(p_limite, 50), 1), 200)
$$;

create or replace function prodo.uid() returns uuid
language plpgsql stable security definer set search_path = prodo, public as $$
declare
  v_cabecera text := nullif(current_setting('request.headers', true), '')::json ->> 'x-prodo-actuacion';
  v_cuenta   uuid;
  v_herramienta text;
begin
  if v_cabecera is null then
    return auth.uid();
  end if;
  -- Con cabecera: o es una actuación válida o es un error. Nunca se cae a la cuenta propia.
  if v_cabecera ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and (auth.jwt() ->> 'client_id') is not null then
    select a.cuenta_id, a.herramienta into v_cuenta, v_herramienta
    from actuaciones a
    join vinculos v on v.acceso_id = a.actor_id and v.cuenta_id = a.cuenta_id
    where a.id = v_cabecera::uuid
      and a.actor_id = auth.uid()
      and a.creado_en > now() - interval '60 seconds'
      and a.creado_en >= v.creado_en;   -- desvincular y volver a vincular no revive actuaciones
  end if;
  if v_cuenta is null then
    raise exception 'La actuación en otra cuenta no es válida o venció' using errcode = '42501';
  end if;
  -- Las lecturas del widget no salen en la actividad, así que con esa actuación no se puede escribir.
  -- El MCP solo hace GET y el POST de /rpc/uid; fuera de la API (sin request.method) no aplica.
  if v_herramienta = 'resumen_widget'
     and coalesce(current_setting('request.method', true), '') not in ('', 'GET', 'HEAD')
     and coalesce(current_setting('request.path', true), '') <> '/rpc/uid' then
    raise exception 'La actuación del widget es de solo lectura' using errcode = '42501';
  end if;
  return v_cuenta;
end; $$;
