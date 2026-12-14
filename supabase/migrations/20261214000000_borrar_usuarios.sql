-- Al borrar un usuario (desde Auth, el panel u otra app del proyecto compartido), el borrado en cascada
-- elimina sus bloques y dispara tocar_tarea. Ese trigger corre con el rol de Auth (supabase_auth_admin),
-- que no tiene acceso al esquema prodo, y el borrado fallaba ("Database error deleting user").
-- Con security definer corre como su dueño, igual que las demás funciones de este esquema.
create or replace function prodo.tocar_tarea() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
begin
  update tareas set actualizado_en = now()
  where id = coalesce(new.tarea_id, old.tarea_id);
  return null;
end; $$;
