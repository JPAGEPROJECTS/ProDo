-- Tareas que se repiten. Al completar una tarea con "repetir", la base crea la siguiente: misma tarea
-- (título, grupo, color, etiquetas, bloques con las casillas desmarcadas, asignación si la persona
-- sigue teniendo acceso) con la fecha límite siguiente, calculada en la zona horaria del dueño.
-- Lo hace un trigger para que funcione igual desde la web, el APK sin conexión, Claude y Gemini.
-- Si se completó tarde, la siguiente salta hasta una fecha que no haya pasado.
-- Limitación: no copia los "compartidos" directos de la tarea (avisarían en cada repetición);
-- en grupos compartidos no hace falta porque el acceso se hereda del grupo.
alter table prodo.tareas
  add column repetir text check (repetir in ('diaria', 'laborables', 'semanal', 'mensual', 'anual')),
  add column repetir_cada smallint not null default 1 check (repetir_cada between 1 and 365),
  add column repeticion_creada boolean not null default false;

create or replace function prodo.siguiente_repeticion(
  p_fecha timestamptz, p_repetir text, p_cada smallint, p_zona text
) returns timestamptz
language plpgsql stable set search_path = prodo, public as $$
declare
  local_ts timestamp := p_fecha at time zone p_zona;
  vueltas int := 0;
begin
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

create or replace function prodo.repetir_tarea() returns trigger
language plpgsql security definer set search_path = prodo, public as $$
declare
  zona text;
  base timestamptz;
  siguiente timestamptz;
  nuevo uuid := gen_random_uuid();
begin
  if new.repetir is null or new.repeticion_creada then
    return new;
  end if;
  select coalesce(p.zona_horaria, 'America/Panama') into zona from perfiles p where p.id = new.dueno_id;
  zona := coalesce(zona, 'America/Panama');
  -- Sin fecha límite: se toma hoy a las 23:59 (hora local del dueño)
  base := coalesce(new.fecha_limite, (date_trunc('day', now() at time zone zona) + interval '23 hours 59 minutes') at time zone zona);
  siguiente := siguiente_repeticion(base, new.repetir, new.repetir_cada, zona);

  insert into tareas (id, dueno_id, grupo_id, titulo, color, fecha_limite, recordatorio, posicion,
                      creada_por_ia, repetir, repetir_cada)
  values (nuevo, new.dueno_id, new.grupo_id, new.titulo, new.color, siguiente,
          case when new.recordatorio is not null and new.fecha_limite is not null
               then siguiente - (new.fecha_limite - new.recordatorio) end,
          new.posicion, new.creada_por_ia, new.repetir, new.repetir_cada);

  insert into bloques (tarea_id, tipo, contenido, marcado, color, nivel, posicion)
  select nuevo, b.tipo, b.contenido, false, b.color, b.nivel, b.posicion
  from bloques b where b.tarea_id = new.id;

  insert into tarea_etiquetas (tarea_id, etiqueta_id)
  select nuevo, te.etiqueta_id from tarea_etiquetas te where te.tarea_id = new.id;

  -- La asignación solo se copia si esa persona tiene acceso a la tarea nueva (vía el grupo)
  if new.asignado_a is not null
     and exists (select 1 from usuarios_de_tarea(nuevo) as u(uid) where u.uid = new.asignado_a) then
    update tareas set asignado_a = new.asignado_a where id = nuevo;
  end if;

  new.repeticion_creada := true;
  return new;
end; $$;

create trigger tareas_repetir
before update of completada on prodo.tareas
for each row
when (new.completada and not old.completada and new.repetir is not null)
execute function prodo.repetir_tarea();

-- La vista "Asignadas a mí" fijó sus columnas al crearse: se recrea para incluir las nuevas
create or replace view prodo.mis_asignadas with (security_invoker = true) as
  select * from prodo.tareas where asignado_a = auth.uid() and not completada;
