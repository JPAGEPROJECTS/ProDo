-- Listas y grupos, como en Microsoft To Do.
--   lista   (tipo 'lista')   : tiene tareas. Va en la raíz o dentro de un grupo.
--   grupo   (tipo 'espacio') : carpeta que solo contiene listas. Siempre en la raíz y sin tareas.
--   sección (tipo 'seccion') : columna del tablero dentro de una lista.
-- 'proyecto' queda en el enum solo por compatibilidad: al guardarse se convierte en 'lista'.
-- Compartir un grupo sigue funcionando (rol_en_grupo se hereda), pero la app comparte listas.

set search_path = prodo, public;

-- ---------- 1) Convertir lo que ya existe ----------
-- Raíz con hijos que no son secciones (o 'espacio' sin tareas) -> grupo.
-- Nivel 1 dentro de un grupo -> lista. Nivel 1 bajo una lista -> sección (ya lo era).
-- Nivel 2: sección si ya lo era y cuelga de una lista dentro de un grupo.
-- Lo demás se aplana como lista dentro del grupo raíz (o en la raíz si no hay grupo).
do $$
declare
  r record;
  nueva uuid;
begin
  create temp table _nuevo on commit drop as
  with recursive a as (
    select id, padre_id, tipo, id as raiz, 0 as nivel from grupos where padre_id is null
    union all
    select g.id, g.padre_id, g.tipo, a.raiz, a.nivel + 1 from grupos g join a on g.padre_id = a.id
  ),
  raices_grupo as (
    select g.id from grupos g
    where g.padre_id is null and (
      exists (select 1 from grupos h where h.padre_id = g.id and h.tipo <> 'seccion')
      or (g.tipo = 'espacio' and not exists (select 1 from tareas t where t.grupo_id = g.id))
    )
  ),
  c as (
    select a.*, (a.raiz in (select id from raices_grupo)) as en_grupo from a
  )
  select id,
    case
      when nivel = 0 then (case when en_grupo then 'espacio' else 'lista' end)::tipo_grupo
      when nivel = 1 and en_grupo then 'lista'::tipo_grupo
      when nivel = 1 then 'seccion'::tipo_grupo
      when nivel = 2 and en_grupo and tipo = 'seccion' then 'seccion'::tipo_grupo
      else 'lista'::tipo_grupo
    end as tipo,
    case
      when nivel <= 1 then padre_id
      when nivel = 2 and en_grupo and tipo = 'seccion' then padre_id
      when en_grupo then raiz
    end as padre_id
  from c;

  update grupos g set tipo = n.tipo, padre_id = n.padre_id
  from _nuevo n
  where n.id = g.id and (g.tipo, g.padre_id) is distinct from (n.tipo, n.padre_id);

  -- Tareas que estaban directo en un grupo: pasan a una lista "General" dentro de él
  for r in
    select g.id, g.dueno_id, g.color from grupos g
    where g.tipo = 'espacio' and exists (select 1 from tareas t where t.grupo_id = g.id)
  loop
    nueva := gen_random_uuid();
    insert into grupos (id, dueno_id, padre_id, tipo, nombre, color, posicion)
    values (nueva, r.dueno_id, r.id, 'lista', 'General', r.color, -1);
    update tareas set grupo_id = nueva where grupo_id = r.id;
  end loop;
end $$;

-- ---------- 2) Reglas ----------
-- security definer: quien edita una lista compartida quizá no ve el grupo que la contiene
create or replace function validar_grupo() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  tipo_padre tipo_grupo;
begin
  if new.tipo = 'proyecto' then
    new.tipo := 'lista';
  end if;

  if new.padre_id is not null then
    select tipo into tipo_padre from grupos where id = new.padre_id;
  end if;

  if new.tipo = 'espacio' then
    if new.padre_id is not null then
      raise exception 'Un grupo no puede ir dentro de otro grupo ni de una lista';
    end if;
    if tg_op = 'UPDATE' and old.tipo <> 'espacio' then
      if exists (select 1 from tareas where grupo_id = new.id) then
        raise exception 'Esta lista tiene tareas: no puede convertirse en grupo';
      end if;
      if exists (select 1 from grupos where padre_id = new.id) then
        raise exception 'Esta lista tiene secciones: no puede convertirse en grupo';
      end if;
    end if;
  elsif new.tipo = 'lista' then
    if new.padre_id is not null and tipo_padre is distinct from 'espacio' then
      raise exception 'Una lista solo puede ir dentro de un grupo';
    end if;
    if tg_op = 'UPDATE' and old.tipo = 'espacio'
       and exists (select 1 from grupos where padre_id = new.id) then
      raise exception 'Este grupo tiene listas: sácalas antes de convertirlo en lista';
    end if;
  elsif new.tipo = 'seccion' then
    if tipo_padre is distinct from 'lista' then
      raise exception 'Una sección solo puede ir dentro de una lista';
    end if;
  end if;
  return new;
end; $$;

create trigger grupos_validar
before insert or update of tipo, padre_id on grupos
for each row execute function validar_grupo();

create or replace function validar_grupo_de_tarea() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
begin
  if new.grupo_id is not null
     and exists (select 1 from grupos where id = new.grupo_id and tipo = 'espacio') then
    raise exception 'Las tareas van en una lista, no en un grupo';
  end if;
  return new;
end; $$;

create trigger tareas_validar_grupo
before insert or update of grupo_id on tareas
for each row execute function validar_grupo_de_tarea();

alter table grupos alter column tipo set default 'lista';
