# Multicuenta en el MCP de ProDo

Estado (2026-12-28): **plan propuesto, esperando el OK**. No se ha cambiado código ni base de datos.

## Cómo funciona hoy

- Claude se conecta por OAuth (Supabase Auth). Cada petición trae el access token; `apps/mcp/src/nucleo.ts` lo valida con `auth.getUser` y crea un cliente con ese token. No hay service role ni sesiones.
- El MCP es sin estado. Las herramientas salen de `packages/core/src/registro.ts` (compartidas con el chat de Gemini).
- Los permisos están en RLS del esquema `prodo`: `auth.uid()`, `rol_en_grupo`, `rol_en_tarea`. Varios triggers y valores por defecto también usan `auth.uid()`.
- Hallazgo (por lectura del SQL, sin probar): las políticas de actualizar `tareas` y `grupos` no validan el `grupo_id` / `padre_id` nuevo. Con un id ajeno se podría mover algo a una lista sin acceso.

## Plan

Cuenta efectiva resuelta en la base, sin claves elevadas:

1. `prodo.uid()` devuelve `auth.uid()`, salvo que la petición traiga una actuación válida; entonces devuelve la cuenta vinculada.
2. El MCP llama a `abrir_actuacion(alias, herramienta)`: valida el vínculo, registra quién/cuenta/herramienta/cuándo y devuelve un id de vida corta que viaja en una cabecera.
3. `prodo.uid()` comprueba en cada consulta que la actuación es del usuario autenticado, está vigente y el vínculo sigue activo.
4. Políticas, funciones, triggers, vista y valores por defecto de `prodo` pasan de `auth.uid()` a `prodo.uid()`.
5. Crear, aceptar, renombrar y desvincular usan `auth.uid()` real y rechazan tokens OAuth (claim `client_id`, por verificar). Actuar en otra cuenta exige token OAuth.
6. El MCP comprueba antes de ejecutar que cada id recibido es visible para la cuenta indicada.

Archivos:

- `supabase/migrations/<fecha>_cuentas_vinculadas.sql` (tablas `vinculos`, `codigos_vinculo`, `alias_cuentas`, `actuaciones`; funciones; políticas) y su script de reversa.
- `esquema_tareas.sql`, `packages/core/src/tipos-db.ts`.
- `packages/core/src/cuentas.ts` (nuevo), `registro.ts` (parámetro `cuenta` solo en MCP, instrucciones).
- `apps/mcp/src/nucleo.ts`, `apps/mcp/test/multicuenta.test.ts` (nuevo), `supabase/tests/rls_test.sql`.
- `apps/web/src/componentes/AjustesCuentas.tsx` (nuevo), `Ajustes.tsx`.

Reversa: redefinir `prodo.uid()` para que devuelva solo `auth.uid()` apaga la función al instante; el script de reversa y el rollback de Vercel quitan el resto.

Despliegue (solo con permiso): primero la migración, después la web y el APK.

## Decisiones pendientes

- [ ] Alias: lo pone quien accede (propuesto).
- [ ] En avisos y "completada por" figura la cuenta en la que se actuó (propuesto).
- [ ] Cerrar el hueco de `grupo_id` / `padre_id` en la misma migración (propuesto: sí).

## Avance

- [x] Revisión de autenticación, herramientas y RLS.
- [x] OK al plan.

## OK recibido (2026-12-28)

Alcance: producción y GitHub cuando todo pase. Alias: cada dueño pone el suyo y quien accede puede cambiarlo para sí. Autoría: la cuenta en la que se actúa. Cerrar el hueco de destino: sí.

## Contrato entre partes (esquema `prodo`)

Dirección: **quien accede** (Jojo) genera el código; **la dueña** (Lili) lo ingresa y acepta.

Tablas (RLS activado, sin escritura directa de clientes): `cuenta_alias(usuario_id pk, alias)`, `vinculos(id, acceso_id, cuenta_id, alias null = el de la dueña, creado_en, único por par)`, `codigos_vinculo` (12 caracteres, hash, 10 min, un solo uso), `actuaciones(id, actor_id, cuenta_id, herramienta, creado_en)` (no se borra al desvincular).

RPC:
- `crear_codigo_vinculo()` -> (codigo text, vence_en timestamptz)
- `ver_codigo_vinculo(p_codigo text)` -> (nombre, correo, usuario) de quien accederá
- `aceptar_codigo_vinculo(p_codigo text)` -> uuid del vínculo
- `desvincular_cuenta(p_vinculo uuid)` (cualquiera de los dos)
- `mi_alias()` -> text; `poner_alias(p_alias text)`
- `renombrar_cuenta(p_vinculo uuid, p_alias text)` (solo quien accede; null vuelve al de la dueña)
- `mis_vinculos()` -> (vinculo_id, direccion 'accedo'|'me_acceden', cuenta_id, nombre, correo, usuario, avatar, alias, creado_en)
- `actividad_en_mi_cuenta(p_limite int default 50)` -> (en, actor_nombre, herramienta)
- `cuentas_mcp()` -> (alias text, propia boolean)
- `abrir_actuacion(p_alias text, p_herramienta text)` -> uuid; null si el alias es el propio; error si no existe o no hay permiso

Reglas:
- Alias: 1 a 30, sin distinguir mayúsculas, único entre las cuentas que ve cada quien (la propia incluida).
- Cabecera `x-prodo-actuacion: <uuid>`. `prodo.uid()`: sin cabecera = `auth.uid()`; con cabecera válida (actor = auth.uid(), menos de 60 s, vínculo vigente, token OAuth) = cuenta vinculada; con cabecera inválida = **error**, nunca la cuenta propia.
- Crear/ver/aceptar/desvincular/renombrar/alias: usan `auth.uid()` real, rechazan token OAuth (claim `client_id`) y la cabecera. `abrir_actuacion` con cuenta ajena exige token OAuth.
- MCP: parámetro `cuenta`. Sin vínculos propios (nada en `cuentas_mcp` ajeno) todo igual que hoy. Con vínculos y sin `cuenta`: error con los alias, sin ejecutar. Toda respuesta con vínculos indica la cuenta. Herramienta `listar_cuentas`.
- Errores en español.

## Resultado (2026-12-28)

- [x] Migración aplicada en producción (estado verificado antes y después), APK y web publicados, MCP 17/17, base de datos 96/96, core 31/31, flujo completo probado en local.
- [ ] Reconectar ProDo en Claude para ver `listar_cuentas` y el parámetro `cuenta`.
- [ ] Vincular la cuenta de Lili y probar crear y borrar una tarea en cada cuenta.
- [ ] Probar en el teléfono la sección "Cuentas vinculadas".
- [ ] Desvincular no deshace lo ya compartido con terceros ni lo movido a otras listas.
- [ ] En móvil, el correo de la fila vinculada se corta.
- [ ] Rotar `VAPID_PRIVATE` si preocupa que haya quedado en el historial local de una sesión.

Respaldo y scripts de reversa: `C:\JPROJECTS\respaldos-prodo\2026-12-28_antes_cuentas\`.
