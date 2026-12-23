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
