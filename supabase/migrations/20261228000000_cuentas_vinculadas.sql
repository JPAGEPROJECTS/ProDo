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
