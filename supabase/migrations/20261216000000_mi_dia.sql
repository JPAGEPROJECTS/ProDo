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
