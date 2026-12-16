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
