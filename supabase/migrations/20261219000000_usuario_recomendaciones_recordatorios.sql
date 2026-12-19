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
