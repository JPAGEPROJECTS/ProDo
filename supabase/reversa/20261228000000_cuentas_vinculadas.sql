-- Reversa de 20261228000000_cuentas_vinculadas.sql. Se pega en el SQL Editor (todo en una transacción).
-- ATENCIÓN: borra los vínculos, los alias y el registro de actividad en cuentas ajenas.
-- Quitar antes (o a la vez) la web y el MCP nuevos. Para solo APAGAR la función sin borrar nada:
--   revoke execute on function prodo.abrir_actuacion(text, text) from authenticated;
begin;

-- Protecciones de destino (se quitan para dejar la base como estaba; vuelve a abrirse ese hueco)
drop trigger if exists tareas_validar_destino on prodo.tareas;
drop trigger if exists grupos_validar_destino on prodo.grupos;
drop function if exists prodo.validar_destino();
drop trigger if exists compartidos_validar_autocompartido on prodo.compartidos;
drop function if exists prodo.validar_autocompartido();
drop trigger if exists tareas_impedir_cambio_dueno on prodo.tareas;
drop trigger if exists grupos_impedir_cambio_dueno on prodo.grupos;
drop function if exists prodo.impedir_cambio_dueno();

-- Funciones, vista, valores por defecto y políticas como estaban (generado desde el catálogo)
CREATE OR REPLACE FUNCTION prodo.notificar_asignacion_nueva()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'prodo', 'public'
AS $function$
declare
  quien text;
begin
  if new.asignado_a is null or new.asignado_a = auth.uid() then return null; end if;
  if not exists (select 1 from usuarios_de_tarea(new.id) u where u = new.asignado_a) then
    raise exception 'Esa persona no tiene acceso a esta tarea';
  end if;
  if exists (select 1 from perfiles where id = new.asignado_a and notif_asignaciones) then
    select coalesce(nombre, correo) into quien from perfiles where id = auth.uid();
    insert into notificaciones (usuario_id, tipo, titulo, url, tarea_id)
    values (new.asignado_a, 'asignada',
            coalesce(quien, 'Alguien') || ' te asignó "' || new.titulo || '"',
            '/tareas/' || new.id, new.id);
  end if;
  return null;
end; $function$
;

CREATE OR REPLACE FUNCTION prodo.notificar_compartido()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'prodo', 'public'
AS $function$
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
  select coalesce(nombre, correo) into quien from perfiles where id = auth.uid();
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
end; $function$
;

CREATE OR REPLACE FUNCTION prodo.notificar_completada()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'prodo', 'public'
AS $function$
declare
  quien text;
begin
  if auth.uid() is null then
    return null;
  end if;
  select coalesce(nombre, correo) into quien from perfiles where id = auth.uid();
  insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
  select u.uid, 'completada',
         coalesce(quien, 'Alguien') || ' completó "' || new.titulo || '"',
         'Una tarea compartida contigo quedó lista',
         '/tareas/' || new.id, new.id
  from usuarios_de_tarea(new.id) as u(uid)
  join perfiles p on p.id = u.uid and p.notif_compartidos
  where u.uid <> auth.uid();
  return null;
end; $function$
;

CREATE OR REPLACE FUNCTION prodo.rol_en_grupo(p_grupo uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'prodo', 'public'
AS $function$
  with recursive cadena as (
    select id, padre_id, dueno_id from grupos where id = p_grupo
    union all
    select g.id, g.padre_id, g.dueno_id from grupos g join cadena c on g.id = c.padre_id
  )
  select case
    when exists (select 1 from cadena where dueno_id = auth.uid()) then 'dueno'
    when exists (select 1 from compartidos s join cadena c on s.grupo_id = c.id
                 where s.usuario_id = auth.uid() and s.rol = 'editor') then 'editor'
    when exists (select 1 from compartidos s join cadena c on s.grupo_id = c.id
                 where s.usuario_id = auth.uid()) then 'lector'
  end
$function$
;

CREATE OR REPLACE FUNCTION prodo.rol_en_tarea(p_tarea uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'prodo', 'public'
AS $function$
  select case
    when t.dueno_id = auth.uid() then 'dueno'
    when exists (select 1 from compartidos c where c.tarea_id = t.id and c.usuario_id = auth.uid() and c.rol = 'editor')
      or rol_en_grupo(t.grupo_id) in ('dueno', 'editor') then 'editor'
    when exists (select 1 from compartidos c where c.tarea_id = t.id and c.usuario_id = auth.uid())
      or rol_en_grupo(t.grupo_id) = 'lector' then 'lector'
  end
  from tareas t where t.id = p_tarea
$function$
;

CREATE OR REPLACE FUNCTION prodo.tareas_marcar_completada()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'prodo', 'public'
AS $function$
begin
  if new.completada and not coalesce(old.completada, false) then
    new.completada_por := coalesce(auth.uid(), new.completada_por);
    new.completada_en  := now();
  elsif not new.completada then
    new.completada_por := null;
    new.completada_en  := null;
  end if;
  return new;
end; $function$
;

CREATE OR REPLACE FUNCTION prodo.validar_y_notificar_asignacion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'prodo', 'public'
AS $function$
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
  if new.asignado_a <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
     and exists (select 1 from perfiles where id = new.asignado_a and notif_asignaciones) then
    select coalesce(nombre, correo) into quien from perfiles where id = auth.uid();
    insert into notificaciones (usuario_id, tipo, titulo, cuerpo, url, tarea_id)
    values (new.asignado_a, 'asignada',
            coalesce(quien, 'Alguien') || ' te asignó "' || new.titulo || '"',
            case when new.fecha_limite is not null then 'Tiene fecha límite' else null end,
            '/tareas/' || new.id, new.id);
  end if;
  return new;
end; $function$
;

create or replace view prodo.mis_asignadas with (security_invoker = true) as
 SELECT id,
    dueno_id,
    grupo_id,
    asignado_a,
    titulo,
    color,
    completada,
    fecha_limite,
    recordatorio,
    recordatorio_enviado,
    posicion,
    creada_por_ia,
    creado_en,
    actualizado_en,
    repetir,
    repetir_cada,
    repeticion_creada,
    fijada,
    completada_por,
    completada_en
   FROM prodo.tareas
  WHERE asignado_a = auth.uid() AND NOT completada;

alter table prodo.mi_dia alter column usuario_id set default auth.uid();
alter table prodo.plantillas alter column dueno_id set default auth.uid();
alter table prodo.recomendaciones alter column usuario_id set default auth.uid();
alter table prodo.recordatorios alter column usuario_id set default auth.uid();

alter policy "ver compartidos" on prodo.compartidos
  using (((usuario_id = auth.uid()) OR (prodo.rol_en_grupo(grupo_id) = 'dueno'::text) OR (prodo.rol_en_tarea(tarea_id) = 'dueno'::text)));
alter policy "mis etiquetas" on prodo.etiquetas
  using ((dueno_id = auth.uid()))
  with check ((dueno_id = auth.uid()));
alter policy "borrar grupos" on prodo.grupos
  using ((dueno_id = auth.uid()));
alter policy "crear grupos" on prodo.grupos
  with check (((dueno_id = auth.uid()) AND ((padre_id IS NULL) OR (prodo.rol_en_grupo(padre_id) = ANY (ARRAY['dueno'::text, 'editor'::text])))));
alter policy "agregar a mi dia" on prodo.mi_dia
  with check (((usuario_id = auth.uid()) AND (prodo.rol_en_tarea(tarea_id) IS NOT NULL)));
alter policy "cambiar mi dia" on prodo.mi_dia
  using ((usuario_id = auth.uid()))
  with check (((usuario_id = auth.uid()) AND (prodo.rol_en_tarea(tarea_id) IS NOT NULL)));
alter policy "quitar de mi dia" on prodo.mi_dia
  using ((usuario_id = auth.uid()));
alter policy "ver mi dia" on prodo.mi_dia
  using ((usuario_id = auth.uid()));
alter policy "borrar mis notificaciones" on prodo.notificaciones
  using ((usuario_id = auth.uid()));
alter policy "marcar leidas" on prodo.notificaciones
  using ((usuario_id = auth.uid()));
alter policy "ver mis notificaciones" on prodo.notificaciones
  using ((usuario_id = auth.uid()));
alter policy "mi perfil" on prodo.perfiles
  using ((id = auth.uid()))
  with check ((id = auth.uid()));
alter policy "ver perfiles" on prodo.perfiles
  using ((auth.uid() IS NOT NULL));
alter policy "borrar mis plantillas" on prodo.plantillas
  using ((dueno_id = auth.uid()));
alter policy "crear plantillas" on prodo.plantillas
  with check ((dueno_id = auth.uid()));
alter policy "editar mis plantillas" on prodo.plantillas
  using ((dueno_id = auth.uid()))
  with check ((dueno_id = auth.uid()));
alter policy "ver mis plantillas" on prodo.plantillas
  using ((dueno_id = auth.uid()));
alter policy "borrar mis recomendaciones" on prodo.recomendaciones
  using ((usuario_id = auth.uid()));
alter policy "crear mis recomendaciones" on prodo.recomendaciones
  with check ((usuario_id = auth.uid()));
alter policy "borrar mis recordatorios" on prodo.recordatorios
  using ((usuario_id = auth.uid()));
alter policy "cambiar mis recordatorios" on prodo.recordatorios
  using ((usuario_id = auth.uid()))
  with check (((usuario_id = auth.uid()) AND (prodo.rol_en_tarea(tarea_id) IS NOT NULL)));
alter policy "crear mis recordatorios" on prodo.recordatorios
  with check (((usuario_id = auth.uid()) AND (prodo.rol_en_tarea(tarea_id) IS NOT NULL)));
alter policy "ver mis recordatorios" on prodo.recordatorios
  using ((usuario_id = auth.uid()));
alter policy "mis dispositivos" on prodo.suscripciones_push
  using ((usuario_id = auth.uid()))
  with check ((usuario_id = auth.uid()));
alter policy "mis etiquetados" on prodo.tarea_etiquetas
  using ((EXISTS ( SELECT 1
   FROM prodo.etiquetas e
  WHERE ((e.id = tarea_etiquetas.etiqueta_id) AND (e.dueno_id = auth.uid())))))
  with check (((EXISTS ( SELECT 1
   FROM prodo.etiquetas e
  WHERE ((e.id = tarea_etiquetas.etiqueta_id) AND (e.dueno_id = auth.uid())))) AND (prodo.rol_en_tarea(tarea_id) IS NOT NULL)));
alter policy "crear tareas" on prodo.tareas
  with check (((dueno_id = auth.uid()) AND ((grupo_id IS NULL) OR (prodo.rol_en_grupo(grupo_id) = ANY (ARRAY['dueno'::text, 'editor'::text])))));

drop function if exists prodo.abrir_actuacion(text, text);
drop function if exists prodo.cuentas_mcp();
drop function if exists prodo.actividad_en_mi_cuenta(int);
drop function if exists prodo.mis_vinculos();
drop function if exists prodo.renombrar_cuenta(uuid, text);
drop function if exists prodo.poner_alias(text);
drop function if exists prodo.mi_alias();
drop function if exists prodo.desvincular_cuenta(uuid);
drop function if exists prodo.aceptar_codigo_vinculo(text);
drop function if exists prodo.ver_codigo_vinculo(text);
drop function if exists prodo.crear_codigo_vinculo();
drop function if exists prodo._buscar_codigo(text);
drop function if exists prodo._alias_valido(text);
drop function if exists prodo._alias_ocupado(uuid, text, uuid, boolean);
drop function if exists prodo._asegurar_alias(uuid);
drop function if exists prodo._alias_de(uuid);
drop function if exists prodo._exigir_sesion_propia();
drop function if exists prodo.uid();
drop table if exists prodo.actuaciones, prodo.intentos_codigo, prodo.codigos_vinculo, prodo.vinculos, prodo.cuenta_alias;

-- Si la migración se aplicó con la CLI, quitarla también del historial
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261228000000';
  end if;
end $$;

commit;
