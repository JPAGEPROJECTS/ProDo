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
