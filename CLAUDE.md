# ProDo — decisiones del proyecto

App de tareas colaborativa (unos 15 usuarios al inicio), manejable con IA desde Claude (MCP) y Gemini (chat en la app). Costo objetivo: $0, solo planes gratuitos.

## Reglas que no se rompen

- **El modelo de datos manda**: `supabase/migrations/20261213000000_esquema_tareas.sql` (`esquema_tareas.sql` en la raíz = todas las migraciones juntas, para pegar en el SQL Editor). No cambiar nombres de tablas ni columnas sin preguntar. Cambios nuevos van en migraciones nuevas.
- **Base de datos compartida con otras apps**: todo vive en el esquema `prodo` (`ESQUEMA` en `packages/core`). Todos los clientes usan `db: { schema: ESQUEMA }` y Realtime `schema: ESQUEMA`. Las funciones fijan `search_path = prodo, public`. No crear triggers ni objetos en `auth` ni en `public`: el perfil se crea con `asegurarPerfil()` al iniciar sesión. El job de cron se llama `prodo-enviar-recordatorios`.
- **Toda la seguridad está en RLS** (`rol_en_grupo`, `rol_en_tarea`). La web, el chat y el MCP usan **siempre el JWT del usuario**, nunca la service role. La service role solo la usa la Edge Function `enviar-push`.
- **Un solo conjunto de acciones** en `packages/core` (Zod + descripción en español + implementación). MCP y Gemini se generan de la misma definición (`herramientasMcp()`, `functionDeclarationsGemini()`); no escribir descripciones dos veces.
- Las acciones llamadas por IA ponen `creada_por_ia = true` (`ctx.origen === "ia"`).
- Antes de borrar tarea/grupo o dejar de compartir, la IA confirma con el usuario (está en las descripciones y en `INSTRUCCIONES_IA`).
- Solo colores del enum `color_app`.
- Código, comentarios y textos en español.

## Stack

- Monorepo pnpm: `apps/web` (Next.js 16 App Router + TS + Tailwind 4, PWA), `apps/mcp` (servidor MCP), `apps/wear` (Wear OS, Kotlin nativo; no es paquete pnpm), `packages/core` (lógica sin React DOM, reutilizable en Expo), `supabase/`.
- Zod 4, TanStack Query 5, dnd-kit, @google/genai, @modelcontextprotocol/sdk, Capacitor 9 (APK).

## Detalles técnicos aprendidos

- **Listas y grupos (como Microsoft To Do)**: en `grupos.tipo`, `lista` tiene tareas; `espacio` es el "grupo de listas" (solo en la raíz, sin tareas); `seccion` es una columna del tablero dentro de una lista. `proyecto` no se usa (el trigger `grupos_validar` lo guarda como lista). La UI dice "Lista" / "Grupo" (`apps/web/src/lib/listas.ts`). Borrar un grupo deja sus listas sueltas.
- **Insertar sin `returning` en `grupos` y `tareas`**: la política de SELECT llama a `rol_en_grupo/rol_en_tarea`, que consultan la tabla y no ven la fila recién insertada en la misma sentencia. Por eso el id se genera en el cliente (`nuevoId()`), se inserta y luego se lee.
- **Contenido de una tarea**: un solo documento TipTap con texto y casillas mezclados. En la base, cada casilla es un bloque `checkbox` y cada tramo de texto entre casillas un bloque `texto` con marcas propias (`bloquesADoc`/`docABloques` en `packages/core/src/nota.ts`); los `titulo`/`separador` antiguos se funden en el texto al editar. La casilla (asa para arrastrar, color, pegado) es `componentes/casillaNodo.ts`. Widget y reloj quitan las marcas (`textoPlano`, `sinMarcas`). Todo cambio pasa por `lib/bloquesTarea.ts`: se guarda en orden (evita "Ese bloque no pertenece a la tarea") y alimenta deshacer/rehacer (`packages/core/src/historial.ts`).
- **Menú lateral**: listas y grupos solo se arrastran en modo "Ordenar".
- Realtime: los DELETE no admiten filtro y solo traen el id; se escuchan sin filtro y se quitan del estado por id.
- La web es una sola página con el estado en la URL (`?vista=`, `?grupo=`, `?tarea=`, `?chat=1`). En Vercel, `/tareas/:id` y `/grupos/:id` (URLs de las notificaciones) redirigen a `/?tarea=` / `/?grupo=`.
- `BUILD_ESTATICO=1` exporta la web estática para el APK (`pageExtensions: ["tsx"]` deja fuera las rutas `route.ts`). En el APK el chat llama a `NEXT_PUBLIC_API_URL/api/chat` (CORS abierto, auth por Bearer).
- MCP: OAuth 2.1 con **Supabase Auth como servidor OAuth** (registro dinámico activado). La pantalla de consentimiento es `apps/web/src/app/oauth/consent`. El MCP es sin estado (Streamable HTTP, `enableJsonResponse`).
- **Sin conexión** (`apps/web/src/lib/sinConexion.ts`): la caché de TanStack Query se persiste en localStorage (`prodo-cache`, 7 días). `useAccion()` pasa por `ejecutarConRespaldo`: sin red (o con cola pendiente, para respetar el orden) las escrituras encolables se guardan en `prodo-pendientes` y se aplican en la caché; se envían al volver la red. `crear_tarea` y `crear_grupo` aceptan `id` opcional (y bloques con id) para que reintentar no duplique. También se encolan compartir/asignar (se resuelven al conectar) y dos operaciones propias: `marcar_leidas` y `actualizar_perfil`. `usePrecarga()` descarga cada 10 min todas las vistas, grupos, etiquetas y el detalle de hasta 300 tareas. Solo el chat con Gemini y la búsqueda de personas necesitan red. Al cerrar sesión se borran cola y caché. Lo que el servidor rechaza de forma permanente pasa a `prodo-pendientes-error` (visible en Ajustes → Sin conexión) y no bloquea la cola. `public/sw.js` (v3) precachea el shell, los `_next/static` que referencia `/`, los fondos y `offline.html`; no intercepta `/api`, `/mcp`, `/oauth` ni `/descargas`.
- **Apariencia** (`lib/apariencia.ts`): `data-tema` en `<html>` redefine los tokens; los temas oscuros llevan además `.dark`. El script inline de `layout.tsx` aplica tema, acento, texto, densidad, movimiento y fuente antes del primer pintado. Si se usa un `text-[Npx]` nuevo, añadir su escala en `globals.css`.
- **Widget "Tarea"** (solo teléfono): colores del tema vía `temaWidget()` en `lib/widgets.ts`. Las casillas marcadas en el widget quedan en `widgets/Marcas.java`; se envían con el access token si sigue vigente (nunca el refresh token) y, si no, al abrir la app.
- Enfoque (`lib/enfoque.ts`), estadísticas, meta diaria y recientes de la paleta se guardan solo en el equipo (localStorage `prodo-*`).
- **Respaldo** (`packages/core/src/respaldo.ts`, Ajustes → Tus datos): exporta solo lo propio a JSON; importar de la misma cuenta conserva ids con `upsert ... ignoreDuplicates` (no duplica), de otra cuenta remapea ids. Necesita red. En el APK se guarda con `@capacitor/filesystem` + `@capacitor/share`.
- **Compartidas**: `mapaCompartidos()` (core) trae todas las filas de `compartidos` visibles y los perfiles; la web decide con `participacion()` (`apps/web/src/lib/compartidas.ts`) si una tarea es "recibida" (avatar del dueño con insignia) o "enviada" (pila de avatares). `tareas.completada_por/completada_en` los llena un trigger; completar una compartida crea la notificación `completada` para los demás. Las repeticiones copian los compartidos directos con `prodo.sin_aviso_compartido` para no volver a avisar.
- **Reloj** (`apps/wear`): Compose para Wear OS, `applicationId` propio (`com.prodo.app.reloj`: con el del teléfono, Galaxy Wearable desinstalaba la app) y mismo `apps/web/.env.apk`. Se actualiza solo con su botón "Actualizar" (`datos/Actualizador.kt`, compara `/descargas/version-reloj.json`); la primera vez se instala por adb y se le da permiso con `adb shell appops set com.prodo.app.reloj REQUEST_INSTALL_PACKAGES allow`. Todas las versiones deben firmarse con la misma clave de depuración (`~/.android/debug.keystore`). Habla directo con Supabase (`datos/Api.kt`) con el JWT del usuario; no usa `packages/core`, así que **si cambia una regla en `acciones/tareas.ts` o en la vista Hoy (`lib/datos.ts`), hay que repetirla en `datos/Repositorio.kt`**. Tiene su propia sesión: no copiar el refresh token del teléfono (se rota y cerraría las dos). Las escrituras van a una cola guardada; completar espera 3 s para poder deshacer. Wear OS no admite pantalla completa desde una notificación: la app abre `AlarmaActivity` ella misma, con el permiso que se da una vez por adb (`appops set com.prodo.app.reloj SYSTEM_ALERT_WINDOW allow`). Los recordatorios personales se programan en el reloj (`Alarmas.kt`); `datos/Recordatorios.kt` repite las reglas de `prodo.siguiente_repeticion` y de `enviar_recordatorios`: **si cambian en SQL, cambiarlas también ahí**.
- Gemini: modelo por `GEMINI_MODELO` (por defecto `gemini-flash-latest`), ciclo de herramientas con tope de 8 pasos, 429 → mensaje amable.

## Comandos

- En local, `prodo` está en `api.schemas` de `supabase/config.jsonc`. Si la base está vacía, `supabase start` falla porque la API no encuentra el esquema: quítalo de `schemas`, arranca, corre `supabase db reset`, vuelve a ponerlo y reinicia.
- `pnpm db:start` / `pnpm db:reset` / `pnpm db:test` (pgTAP) / `pnpm db:tipos`
- `pnpm test` (Vitest: core con integración contra Supabase local, MCP de punta a punta)
- `pnpm dev` (web en :3000), `pnpm --filter @prodo/mcp dev` (MCP en :3001)
- `pnpm apk` → `entregables/ProDo.apk` (necesita Android SDK y JDK 21). También lo copia a `apps/web/public/descargas/ProDo.apk` (ignorado por git; el export estático lo saca del propio APK).
- `pnpm apk:reloj` → `entregables/ProDo-reloj.apk` (Android SDK 37.2 y JDK 21). Pruebas: `./gradlew :app:testDebugUnitTest` en `apps/wear` (deja capturas en `build/capturas`). `pnpm publicar` también lo compila y lo sube.
- `pnpm publicar` → APK del teléfono y del reloj + deploy de producción en Vercel. **Regla: después de cualquier cambio, correr `pnpm publicar` y luego commit + push a GitHub (`origin/master`)** para que la web y el botón "Descargar app para Android" del login (`/descargas/ProDo.apk`) queden siempre actualizados.
- `apps/web/public/descargas/LexicoApp.apk` es de otro proyecto (`~/AndroidStudioProjects/LexicoApp`), sugerido en Ajustes → Apps sugeridas. Está fuera de git: si falta, compílalo allí (`gradlew assembleRelease`) y cópialo antes de publicar.
