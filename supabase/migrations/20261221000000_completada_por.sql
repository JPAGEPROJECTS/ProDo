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
