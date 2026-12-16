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
