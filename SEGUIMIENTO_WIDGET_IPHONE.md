# Seguimiento: widget de iPhone y ProDo en iOS

Rama `widget-iphone`, carpeta `C:\JPROJECTS\ProDo-widget`. Plan en `PLAN_WIDGET.md`, pedido en `PROMPT_WIDGET.md`.
Estado al 31/12/2026. **Todavía sin publicar.**

## Publicado el 2026-12-31

Migraciones `20261231000000` y `20261231000100` aplicadas en producción y verificadas; web, MCP y APK publicados (incluye Luna 1.4); commit y push hechos. Comprobado en producción: `/abrir` responde 200 y `buscar_tareas` devuelve `en_hoy`. Falta: probar en iPhone, llamar `resumen_widget` con una cuenta vinculada y correr las pruebas que necesitan Supabase local. Donde más abajo diga que no está publicado, vale esta nota.

## Estado por fase

| Fase | Qué | En el código |
|---|---|---|
| 1 | `en_hoy` en `buscar_tareas`; completar dos veces | Hecho (`acciones/tareas.ts`, `test/tareas.test.ts`) |
| 2 | `perfiles.apariencia` y copia desde la web | Hecho (migración `20261231000000`, `core/apariencia.ts`, `web/lib/aparienciaPerfil.ts`) |
| 3 | `resumen_widget` | Hecho (`acciones/widget.ts`, `test/widget.test.ts`), fuera de Gemini |
| 4 | `tools/list`, `structuredContent`, actividad | Hecho (`mcp/nucleo.ts`, migración `20261231000100`, pruebas) |
| 5 | `/abrir` y service worker | Hecho (`app/abrir/page.tsx`, `public/sw.js`) |
| 6 | Revisión iOS | Hecha, sin corregir: `docs/REVISION_IOS.md` |
| Docs | Contrato del widget y pasos en iPhone | `docs/WIDGET_IPHONE.md` |

## Comprobado

Corrida de A7 (31/12/2026, 15:16 a 15:21, sin Docker):

- Typecheck de `core`, `mcp` y `web`: pasa.
- Lint: `core` y `mcp` limpios; `web` con 0 errores y 4 avisos en archivos que esta rama no toca.
- Vitest `core`: 42 pasan, 6 omitidas. Vitest `mcp`: 1 pasa, 18 omitidas. Las omitidas necesitan Supabase local.

Informado al coordinador (A7 no lo repitió):

- Base con PGlite (A5): `cuentas_vinculadas` 75/75, `rls` 21/21, casos extra 80/80.
- Builds normal y estático (`BUILD_ESTATICO=1`): OK.

Después de la corrida de A7 hubo cambios (por ejemplo, `apps/mcp/test/widget.test.ts` es nuevo): conviene repetir tipos y pruebas antes del commit.

## Falta

- [ ] Integración de `core` y `mcp` y `pnpm db:test` con Supabase local (Docker está apagado).
- [ ] Revisar `/abrir` en 390×844, claro y oscuro.
- [ ] Publicar (lo hace el coordinador).
- [ ] Probar en iPhone (lista en `docs/WIDGET_IPHONE.md`): `webapp://`, notificaciones y el widget.
- [ ] Decidir qué hallazgos de la revisión iOS se corrigen.
- [x] `CLAUDE.md` actualizado.
- [ ] Al publicar, cambiar una vez el tema o el acento en el iPhone: el perfil vacío lo llena el primer equipo que abra la app.

## Observaciones

- El tema y el acento en `perfiles` los ve cualquier usuario con sesión (aceptado por el dueño).
- Con cuentas vinculadas la respuesta llega como `{ cuenta, resultado }`; el widget debe leer `resultado`.
- `hoy` usa la zona del perfil; la web usa la del equipo. Pueden diferir si no coinciden.
- `apps/web/tsconfig.tsbuildinfo` aparece modificado por la compilación: no incluirlo en el commit.

## Orden para publicar

1. Migración `20261231000000_apariencia.sql`.
2. Migración `20261231000100_actividad_lecturas.sql`.
3. Web y MCP (mismo despliegue de Vercel).
4. Commit y push.

Reversas en `supabase/reversa/`.
