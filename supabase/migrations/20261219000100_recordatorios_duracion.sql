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
