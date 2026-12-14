-- Al registrarse (Google o enlace mágico) se crea su fila en "perfiles".
-- No cambia tablas ni columnas del esquema base: solo agrega una función y un trigger en auth.users.
create or replace function public.crear_perfil_al_registrarse() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles (id, correo, nombre)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end; $$;

create trigger al_registrarse_crear_perfil
after insert on auth.users
for each row execute function public.crear_perfil_al_registrarse();

-- Usuarios que ya existían antes de esta migración
insert into public.perfiles (id, correo, nombre)
select id, lower(email), split_part(email, '@', 1) from auth.users where email is not null
on conflict (id) do nothing;
