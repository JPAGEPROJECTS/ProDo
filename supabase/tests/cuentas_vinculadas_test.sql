-- Pruebas de cuentas vinculadas (pgTAP). Se corren con: pnpm db:test
-- Jojo (quien accede) y Lili (dueña de su cuenta). Cada "como(...)" simula una petición a la API:
--   como(quien)                    sesión de la app
--   como(quien, true)              token OAuth del conector (MCP)
--   como(quien, true, actuacion)   MCP con la cabecera x-prodo-actuacion
begin;
set search_path = prodo, public, extensions;
select plan(75);

\set jojo '33333333-3333-4333-8333-333333333333'
\set lili '44444444-4444-4444-8444-444444444444'
\set otra '55555555-5555-4555-8555-555555555555'
\set lista_jojo 'cccccccc-0000-4000-8000-000000000001'
\set lista_lili 'cccccccc-0000-4000-8000-000000000002'
\set tarea_jojo 'dddddddd-0000-4000-8000-000000000001'
\set tarea_lili 'dddddddd-0000-4000-8000-000000000002'
\set grupo_lili 'cccccccc-0000-4000-8000-000000000003'

insert into auth.users (id, email, aud, role) values
  (:'jojo', 'jojo@ejemplo.com', 'authenticated', 'authenticated'),
  (:'lili', 'lili@ejemplo.com', 'authenticated', 'authenticated'),
  (:'otra', 'otra@ejemplo.com', 'authenticated', 'authenticated');
insert into perfiles (id, correo, nombre, usuario) values
  (:'jojo', 'jojo@ejemplo.com', 'Jonathan', 'jojo'),
  (:'lili', 'lili@ejemplo.com', 'Liliana Ruiz', null),
  (:'otra', 'otra@ejemplo.com', 'Liliana Otra', null);
insert into grupos (id, dueno_id, tipo, nombre) values
  (:'lista_jojo', :'jojo', 'lista', 'De Jojo'),
  (:'lista_lili', :'lili', 'lista', 'De Lili'),
  (:'grupo_lili', :'lili', 'espacio', 'Grupo de Lili');
insert into tareas (id, dueno_id, grupo_id, titulo) values
  (:'tarea_jojo', :'jojo', :'lista_jojo', 'Tarea de Jojo'),
  (:'tarea_lili', :'lili', :'lista_lili', 'Tarea de Lili');

create or replace function pg_temp.como(quien uuid, mcp boolean default false, actuacion text default null)
returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', (jsonb_build_object('sub', quien, 'role', 'authenticated')
    || case when mcp then '{"client_id":"claude"}'::jsonb else '{}'::jsonb end)::text, true);
  perform set_config('request.headers', case when actuacion is null then ''
    else json_build_object('x-prodo-actuacion', actuacion)::text end, true);
end $$;

-- ---------- 1) Sin vínculos nada cambia ----------
select pg_temp.como(:'jojo', true);
select is(prodo.uid(), :'jojo'::uuid, 'sin cabecera, la cuenta efectiva es la propia');
select results_eq($$select alias, propia from cuentas_mcp()$$, $$values ('jojo'::text, true)$$,
  'sin vínculos solo aparece la cuenta propia');
select is(abrir_actuacion('JOJO', 'crear_tarea'), null, 'el alias propio (sin mayúsculas) no abre actuación');
select throws_ok($$select abrir_actuacion('lili', 'x')$$, '42501', 'No hay ninguna cuenta con el alias "lili"',
  'sin vínculo no se puede actuar');

-- ---------- 2) Código ----------
select throws_ok($$select * from crear_codigo_vinculo()$$, '42501', 'Esto solo se puede hacer desde la app de ProDo',
  'desde el MCP no se puede crear un código');
select pg_temp.como(:'jojo');
select set_config('t.codigo', codigo, true) from crear_codigo_vinculo();
select ok(current_setting('t.codigo') ~ '^[A-HJ-NP-Z2-9]{12}$', 'el código tiene 12 caracteres sin ambiguos');
select throws_ok($$select * from codigos_vinculo$$, '42501', null, 'los clientes no leen la tabla de códigos');
select throws_ok($$select * from ver_codigo_vinculo(current_setting('t.codigo'))$$, 'P0001', null,
  'el código propio no se puede usar');
reset role;
select ok((select codigo_hash <> current_setting('t.codigo') and length(codigo_hash) = 64
           and vence_en = creado_en + interval '10 minutes' from codigos_vinculo where acceso_id = :'jojo'), 'se guarda el hash, 10 minutos');

select pg_temp.como(:'lili', true);
select throws_ok($$select aceptar_codigo_vinculo(current_setting('t.codigo'))$$, '42501', null,
  'desde el MCP no se puede aceptar');
select throws_ok($$select * from ver_codigo_vinculo(current_setting('t.codigo'))$$, '42501', null,
  'desde el MCP no se puede ver un código');
select pg_temp.como(:'lili');
select results_eq($$select nombre, correo, usuario from ver_codigo_vinculo(lower(current_setting('t.codigo')))$$,
  $$values ('Jonathan'::text, 'jojo@ejemplo.com'::text, 'jojo'::text)$$, 'Lili ve quién tendrá acceso');

-- Vencido
reset role;
update codigos_vinculo set vence_en = now() - interval '1 second';
select pg_temp.como(:'lili');
select is(aceptar_codigo_vinculo(current_setting('t.codigo')), null, 'un código vencido no sirve');
reset role;
update codigos_vinculo set vence_en = now() + interval '10 minutes';
select pg_temp.como(:'lili');
select set_config('t.vinculo', aceptar_codigo_vinculo(current_setting('t.codigo'))::text, true);
select ok(current_setting('t.vinculo') <> '', 'Lili acepta y queda el vínculo');
select is(aceptar_codigo_vinculo(current_setting('t.codigo')), null, 'un código ya usado no sirve');
select throws_ok($$insert into vinculos (acceso_id, cuenta_id) values ('44444444-4444-4444-8444-444444444444', '33333333-3333-4333-8333-333333333333')$$,
  '42501', null, 'no se puede insertar un vínculo a mano');

-- Límite de intentos (ya van 2 fallos de Lili)
select count(aceptar_codigo_vinculo('ZZZZZZZZZZZZ')) from generate_series(1, 8);
select throws_ok($$select aceptar_codigo_vinculo('ZZZZZZZZZZZZ')$$, 'P0001', 'Demasiados intentos. Espera unos minutos.',
  'a los 10 fallos se bloquea');
reset role;
delete from intentos_codigo;

-- ---------- 3) Alias ----------
select pg_temp.como(:'jojo');
select results_eq($$select direccion, cuenta_id, alias, correo from mis_vinculos()$$,
  $$values ('accedo'::text, '44444444-4444-4444-8444-444444444444'::uuid, 'Liliana'::text, 'lili@ejemplo.com'::text)$$,
  'Jojo ve la cuenta a la que accede con el alias de la dueña');
select lives_ok($$select renombrar_cuenta(current_setting('t.vinculo')::uuid, 'lili')$$, 'quien accede la renombra');
select throws_ok($$select renombrar_cuenta(current_setting('t.vinculo')::uuid, 'JoJo')$$, 'P0001',
  'Ya usas ese alias para otra cuenta', 'no puede repetir su propio alias, sin distinguir mayúsculas');
select throws_ok($$select poner_alias('LILI')$$, 'P0001', null, 'ni ponerse el alias de la otra cuenta');
select throws_ok($$select poner_alias('   ')$$, 'P0001', null, 'ni uno vacío');
select pg_temp.como(:'lili');
select throws_ok($$select renombrar_cuenta(current_setting('t.vinculo')::uuid, 'x')$$, 'P0001', 'Ese vínculo no existe',
  'la dueña no renombra lo que ve quien accede');
select results_eq($$select direccion, cuenta_id, alias from mis_vinculos()$$,
  $$values ('me_acceden'::text, '33333333-3333-4333-8333-333333333333'::uuid, 'jojo'::text)$$,
  'Lili ve quién accede a la suya');
select throws_ok($$select abrir_actuacion('jojo', 'x')$$, '42501', null, 'el vínculo es de una sola dirección');

-- Segunda cuenta con el mismo nombre: recibe un número
select pg_temp.como(:'jojo');
select renombrar_cuenta(current_setting('t.vinculo')::uuid, null);
select set_config('t.codigo2', codigo, true) from crear_codigo_vinculo();
select pg_temp.como(:'otra');
select set_config('t.vinculo2', aceptar_codigo_vinculo(current_setting('t.codigo2'))::text, true);
select pg_temp.como(:'jojo');
select results_eq($$select alias, propia from cuentas_mcp()$$,
  $$values ('jojo'::text, true), ('Liliana'::text, false), ('Liliana 2'::text, false)$$, 'alias sin repetir');
select renombrar_cuenta(current_setting('t.vinculo')::uuid, 'lili');

-- ---------- 4) Actuar en la cuenta vinculada ----------
select throws_ok($$select abrir_actuacion('lili', 'crear_tarea')$$, '42501',
  'Actuar en otra cuenta solo se permite desde el conector (MCP)', 'sin token OAuth no se actúa');
select pg_temp.como(:'jojo', true);
select set_config('t.act', abrir_actuacion('LiLi', 'crear_tarea')::text, true);
select pg_temp.como(:'jojo', true, current_setting('t.act'));
select is(prodo.uid(), :'lili'::uuid, 'con la cabecera, la cuenta efectiva es la de Lili');
select is((select count(*)::int from tareas where id = :'tarea_jojo'), 0, 'como Lili no se ve lo de Jojo');
select is((select titulo from tareas where id = :'tarea_lili'), 'Tarea de Lili', 'y sí lo de Lili');
select lives_ok($$insert into tareas (dueno_id, grupo_id, titulo) values ('44444444-4444-4444-8444-444444444444', 'cccccccc-0000-4000-8000-000000000002', 'Nueva')$$,
  'crea en la cuenta de Lili');
select throws_ok($$insert into tareas (dueno_id, titulo) values ('33333333-3333-4333-8333-333333333333', 'x')$$,
  '42501', null, 'no crea a nombre de Jojo mientras actúa como Lili');
select throws_ok($$insert into bloques (tarea_id, tipo, contenido, posicion) values ('dddddddd-0000-4000-8000-000000000001', 'texto', 'x', 0)$$,
  '42501', null, 'un id de otra cuenta no sirve');
insert into mi_dia (tarea_id, fecha) values (:'tarea_lili', current_date);
insert into recordatorios (tarea_id, cuando) values (:'tarea_lili', now() - interval '1 minute');
insert into plantillas (nombre) values ('p');
select is((select usuario_id from recordatorios where tarea_id = :'tarea_lili'), :'lili'::uuid,
  'los valores por defecto usan la cuenta de Lili');
update tareas set completada = true where id = :'tarea_lili';
select is((select completada_por from tareas where id = :'tarea_lili'), :'lili'::uuid, 'completada por Lili');
update tareas set completada = false where id = :'tarea_lili';
update perfiles set nombre = 'hackeada' where id = :'lili';
select throws_ok($$insert into suscripciones_push (usuario_id, endpoint) values ('44444444-4444-4444-8444-444444444444', 'x')$$,
  '42501', null, 'no registra dispositivos en la otra cuenta');
select throws_ok($$select poner_alias('z')$$, '42501', null, 'con cabecera no se cambian alias');
select throws_ok($$select desvincular_cuenta(current_setting('t.vinculo')::uuid)$$, '42501', null,
  'ni se desvincula');
select throws_ok($$select abrir_actuacion('lili', 'x')$$, '42501', null, 'ni se anida otra actuación');

-- Autocompartirse desde la cuenta ajena
select throws_ok($$insert into compartidos (tarea_id, usuario_id, rol) values ('dddddddd-0000-4000-8000-000000000002', '33333333-3333-4333-8333-333333333333', 'editor')$$,
  '42501', 'No puedes compartirte cosas de la cuenta en la que actúas', 'no se comparte una tarea a sí mismo');
select throws_ok($$insert into compartidos (grupo_id, usuario_id, rol) values ('cccccccc-0000-4000-8000-000000000002', '33333333-3333-4333-8333-333333333333', 'lector')$$,
  '42501', null, 'ni una lista');
select lives_ok($$insert into compartidos (tarea_id, usuario_id, rol) values ('dddddddd-0000-4000-8000-000000000002', '55555555-5555-4555-8555-555555555555', 'lector')$$,
  'sí se comparte con otra persona');
select throws_ok($$update compartidos set usuario_id = '33333333-3333-4333-8333-333333333333' where usuario_id = '55555555-5555-4555-8555-555555555555'$$,
  '42501', null, 'ni se reasigna un compartido hacia sí mismo');
delete from compartidos where usuario_id = '55555555-5555-4555-8555-555555555555';
-- Un acceso que ya existía se sigue copiando al repetirse la tarea
reset role;
select set_config('request.headers', '', true);
insert into compartidos (tarea_id, usuario_id, rol) values (:'tarea_lili', :'jojo', 'lector');
select pg_temp.como(:'jojo', true, current_setting('t.act'));
update tareas set repetir = 'diaria' where id = :'tarea_lili';
select lives_ok($$update tareas set completada = true where id = 'dddddddd-0000-4000-8000-000000000002'$$,
  'completar una repetida ya compartida con quien actúa sigue funcionando');
select is((select count(*)::int from compartidos where usuario_id = :'jojo'), 2, 'la repetición conserva el acceso');
reset role;
delete from tareas where titulo = 'Tarea de Lili' and id <> :'tarea_lili';
delete from compartidos where usuario_id = :'jojo';
update tareas set repetir = null, completada = false, repeticion_creada = false where id = :'tarea_lili';
select pg_temp.como(:'jojo', true, current_setting('t.act'));
select throws_ok($$update tareas set dueno_id = '33333333-3333-4333-8333-333333333333' where id = 'dddddddd-0000-4000-8000-000000000002'$$,
  '42501', 'No se puede cambiar el dueño', 'actuando no se cambia el dueño');

-- El aviso le llega a Lili (así corre pg_cron: sin usuario ni cabecera)
reset role;
select set_config('request.jwt.claims', '', true), set_config('request.headers', '', true);
select is((select nombre from perfiles where id = :'lili'), 'Liliana Ruiz', 'no cambió el perfil ajeno');
select lives_ok($$select enviar_recordatorios()$$, 'el job de recordatorios sigue funcionando');
select results_eq(
  $$select distinct usuario_id from notificaciones where tarea_id = 'dddddddd-0000-4000-8000-000000000002' and tipo = 'recordatorio'$$,
  $$values ('44444444-4444-4444-8444-444444444444'::uuid)$$, 'el recordatorio le llega a Lili');

-- ---------- 5) Cabeceras inválidas: error, nunca la cuenta propia ----------
select pg_temp.como(:'jojo', true, gen_random_uuid()::text);
select throws_ok($$select prodo.uid()$$, '42501', 'La actuación en otra cuenta no es válida o venció', 'id inventado');
select throws_ok($$select * from tareas$$, '42501', null, 'y las consultas fallan');
select pg_temp.como(:'jojo', true, 'basura');
select throws_ok($$select prodo.uid()$$, '42501', null, 'cabecera que no es uuid');
select pg_temp.como(:'jojo', false, current_setting('t.act'));
select throws_ok($$select prodo.uid()$$, '42501', null, 'sin token OAuth no vale');
select pg_temp.como(:'otra', true, current_setting('t.act'));
select throws_ok($$select prodo.uid()$$, '42501', null, 'la actuación de otro no vale');
reset role;
update actuaciones set creado_en = now() - interval '50 seconds';
update vinculos set creado_en = now() - interval '1 hour';
select pg_temp.como(:'jojo', true, current_setting('t.act'));
select is(prodo.uid(), :'lili'::uuid, 'a los 50 segundos todavía vale');
reset role;
update actuaciones set creado_en = now() - interval '61 seconds';
select pg_temp.como(:'jojo', true, current_setting('t.act'));
select throws_ok($$select prodo.uid()$$, '42501', null, 'vence a los 60 segundos');

-- ---------- 6) Desvincular ----------
select pg_temp.como(:'jojo', true);
select set_config('t.act', abrir_actuacion('lili', 'borrar_tarea')::text, true);
select pg_temp.como(:'lili');
select results_eq($$select actor_nombre, herramienta from actividad_en_mi_cuenta(1)$$,
  $$values ('Jonathan'::text, 'borrar_tarea'::text)$$, 'Lili ve lo que se hizo en su cuenta');
select lives_ok($$select desvincular_cuenta(current_setting('t.vinculo')::uuid)$$, 'la dueña desvincula');
select is((select count(*)::int from actividad_en_mi_cuenta()), 2, 'el registro se conserva');
select pg_temp.como(:'jojo', true, current_setting('t.act'));
select throws_ok($$select prodo.uid()$$, '42501', null, 'efecto inmediato: la actuación abierta deja de valer');
select pg_temp.como(:'jojo', true);
select throws_ok($$select abrir_actuacion('lili', 'x')$$, '42501', null, 'y no se puede abrir otra');

-- ---------- 7) Destino de tareas y listas ----------
select throws_ok($$update tareas set grupo_id = 'cccccccc-0000-4000-8000-000000000002' where id = 'dddddddd-0000-4000-8000-000000000001'$$,
  '42501', 'No tienes permiso para mover algo a esa lista o grupo', 'no se mueve una tarea a una lista sin acceso');
select throws_ok($$update grupos set padre_id = 'cccccccc-0000-4000-8000-000000000003' where id = 'cccccccc-0000-4000-8000-000000000001'$$,
  '42501', null, 'no se mete una lista en un grupo sin acceso');
reset role;
insert into compartidos (grupo_id, usuario_id, rol) values (:'lista_lili', :'jojo', 'lector');
insert into compartidos (tarea_id, usuario_id, rol) values (:'tarea_lili', :'otra', 'editor');
select pg_temp.como(:'jojo');
select throws_ok($$update tareas set grupo_id = 'cccccccc-0000-4000-8000-000000000002' where id = 'dddddddd-0000-4000-8000-000000000001'$$,
  '42501', null, 'un lector del destino tampoco');
reset role;
update compartidos set rol = 'editor' where grupo_id = :'lista_lili';
select pg_temp.como(:'jojo');
select lives_ok($$update tareas set grupo_id = 'cccccccc-0000-4000-8000-000000000002' where id = 'dddddddd-0000-4000-8000-000000000001'$$,
  'un editor del destino sí');
select pg_temp.como(:'otra');
select lives_ok($$update tareas set titulo = 'Editada', grupo_id = grupo_id where id = 'dddddddd-0000-4000-8000-000000000002'$$,
  'editar sin mover no exige acceso a la lista');
select pg_temp.como(:'lili');
select lives_ok($$update grupos set padre_id = 'cccccccc-0000-4000-8000-000000000003' where id = 'cccccccc-0000-4000-8000-000000000002'$$,
  'la dueña agrupa su lista');
select lives_ok($$update grupos set padre_id = null where id = 'cccccccc-0000-4000-8000-000000000002'$$,
  'y la desagrupa');
select lives_ok($$delete from grupos where id = 'cccccccc-0000-4000-8000-000000000002'$$,
  'borrar una lista (deja sus tareas sueltas) sigue funcionando');


-- ---------- Un editor no se queda como dueño ----------
reset role;
select set_config('request.headers', '', true);
select pg_temp.como(:'otra');
select throws_ok($$update tareas set dueno_id = '55555555-5555-4555-8555-555555555555' where id = 'dddddddd-0000-4000-8000-000000000002'$$,
  '42501', 'No se puede cambiar el dueño', 'un editor no se apropia de una tarea');
select pg_temp.como(:'jojo');
select throws_ok($$update grupos set dueno_id = '44444444-4444-4444-8444-444444444444' where id = 'cccccccc-0000-4000-8000-000000000001'$$,
  '42501', 'No se puede cambiar el dueño', 'ni el dueño lo cambia');
select lives_ok($$update tareas set dueno_id = dueno_id, titulo = 'Igual' where id = 'dddddddd-0000-4000-8000-000000000001'$$,
  'reenviar el mismo dueño (upsert del respaldo) sigue pasando');

-- ---------- 8) Service role y visitantes ----------
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true), set_config('request.headers', '', true);
set local role service_role;
select lives_ok($$update tareas set grupo_id = 'cccccccc-0000-4000-8000-000000000001' where id = 'dddddddd-0000-4000-8000-000000000002'$$,
  'la service role mueve sin restricciones');
reset role;
set local role anon;
select throws_ok($$select prodo.abrir_actuacion('lili', 'x')$$, '42501', null, 'un visitante no llama estas funciones');

reset role;
select set_config('request.jwt.claims', '', true);
select lives_ok($$delete from auth.users where id in ('33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444')$$,
  'borrar usuarios sigue funcionando');

select * from finish();
rollback;
