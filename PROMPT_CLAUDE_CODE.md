# Prompt para Claude Code — App de tareas con IA

Copia todo lo que está debajo de la línea y pégalo en Claude Code, dentro de una carpeta vacía que tenga estos archivos: `esquema_tareas.sql`, `enviar-push.ts` y `sw-notificaciones.js`.

---

Vamos a construir una app de tareas colaborativa que se puede manejar con IA, tanto desde Claude (con un servidor MCP) como desde Gemini (con un chat dentro de la app). Está pensada para unos 15 usuarios al principio y tiene que costar $0, usando solo planes gratuitos.

## Antes de escribir código

1. Lee `esquema_tareas.sql`, `enviar-push.ts` y `sw-notificaciones.js`. Ya están probados contra PostgreSQL 16, así que son la fuente de verdad del modelo de datos. No cambies nombres de tablas ni columnas sin preguntarme.
2. Hazme un plan corto por fases y espera a que lo apruebe.
3. Crea un `CLAUDE.md` con las decisiones de este prompt para que se mantengan en las próximas sesiones.

## Stack (fijo)

- **Frontend:** Next.js (App Router) + TypeScript + Tailwind, como **PWA instalable** (manifest y service worker). Lo despliego en Vercel (plan Hobby).
- **Backend:** Supabase (plan gratis): Postgres, Auth, Realtime, Edge Functions y pg_cron.
- **Móvil:** por ahora es la PWA. Organiza el código para que después se pueda pasar a React Native con Expo reutilizando la lógica: la lógica de datos va en `packages/core` y no depende de React DOM.
- **Monorepo:** pnpm workspaces → `apps/web`, `apps/mcp`, `packages/core`, `supabase/`.
- **Validación:** Zod. **Estado del servidor:** TanStack Query.

## Modelo de datos (ya definido en `esquema_tareas.sql`)

- **grupos**: anidables (espacio > proyecto > lista > sección), con color, ícono (emoji), archivado y posición. Un trigger impide ciclos.
- **tareas**: título, color, completada, fecha límite, recordatorio, `asignado_a`, `creada_por_ia` y posición. Pueden ir sueltas, sin grupo.
- **bloques**: el contenido mixto de cada tarea, de tipo `texto | checkbox | titulo | separador`, con `marcado`, `color`, `nivel` (sangría 0–3) y `posicion`.
- **etiquetas** y **tarea_etiquetas**: son personales de cada usuario.
- **compartidos**: comparten un grupo (se hereda a todo lo que tiene adentro) o una tarea, con rol `lector | editor`. Solo el dueño puede compartir.
- **notificaciones** y **suscripciones_push**: las notificaciones se generan con triggers (compartido, asignada) y con pg_cron cada minuto (recordatorio).
- Los colores son el enum `color_app`, una paleta fija.
- **Toda la seguridad está en RLS** (`rol_en_grupo`, `rol_en_tarea`). El frontend y el MCP nunca deben usar la service role key para operaciones de usuario. Siempre van con el JWT del usuario, para que la base de datos aplique los permisos.

## Núcleo compartido: `packages/core`

Hay un solo conjunto de acciones, y lo usan la UI, el servidor MCP y el chat de Gemini. Cada acción tiene un esquema Zod de entrada, una descripción en español para la IA y una implementación que recibe un cliente de Supabase ya autenticado.

Acciones mínimas:

- `listar_grupos`, `crear_grupo`, `editar_grupo`, `archivar_grupo`
- `buscar_tareas` (por texto, grupo, etiqueta, asignado, pendientes o vencidas), `ver_tarea` (con sus bloques)
- `crear_tarea`: acepta bloques iniciales, por ejemplo una lista de checkboxes con texto intermedio. Siempre pone `creada_por_ia = true` cuando la llama una IA.
- `editar_tarea`, `completar_tarea`, `borrar_tarea`, `mover_tarea`
- `agregar_bloques`, `editar_bloque`, `marcar_checkbox`, `reordenar_bloques`, `borrar_bloque`
- `asignar_tarea`, `compartir` (grupo o tarea), `dejar_de_compartir`
- `etiquetar_tarea`, `quitar_etiqueta`

Reglas para la IA en las descripciones:

- Antes de editar o borrar, resolver por id. Si el nombre es ambiguo, buscar primero.
- Antes de borrar una tarea o un grupo, o de dejar de compartir, confirmar con el usuario.
- Usar solo colores del enum.

Exporta las acciones en dos formatos generados desde la misma definición: herramientas MCP y `functionDeclarations` de Gemini. No escribas las descripciones dos veces.

## UI (`apps/web`)

- Inicio de sesión con Google (Supabase Auth) y con enlace mágico por correo. Al registrarse se crea la fila en `perfiles`.
- Barra lateral con el árbol de grupos (se puede arrastrar para mover y reordenar), etiquetas, y las vistas "Hoy", "Próximas" y "Asignadas a mí" (esta usa la vista `mis_asignadas`).
- Editor de tareas por bloques, estilo Notion:
  - Enter crea un bloque nuevo del mismo tipo.
  - `/` abre un menú para cambiar el tipo.
  - Tab y Shift+Tab cambian el nivel.
  - Se puede arrastrar para reordenar.
  - Cada bloque tiene un selector de color.
  - Guardado optimista: cada cambio se guarda por bloque, no reescribiendo la tarea entera.
- **Tiempo real:** suscribirse con Supabase Realtime a la tarea o grupo abierto y a `notificaciones`. Los cambios de otros usuarios o de la IA aparecen sin recargar. En los DELETE solo llega el id, así que se quitan del estado por id.
- Diálogo para compartir: buscar el perfil por correo y elegir lector o editor.
- Campanita con las notificaciones, que se pueden marcar como leídas.
- Ajustes: zona horaria, activar o desactivar cada tipo de notificación, y botón "Activar notificaciones" (usa el código comentado de `sw-notificaciones.js`).
- Las tareas que creó la IA llevan un indicador visual pequeño.
- Diseño responsive pensado primero para el celular, con modo oscuro.

## Chat con Gemini dentro de la app

- Panel de chat con el modelo Gemini Flash más reciente del nivel gratuito. Usa function calling con las acciones del núcleo.
- La llamada a Gemini va en una ruta del servidor (`/api/chat`) que guarda la API key. Esa ruta ejecuta las acciones con el JWT del usuario que hace la petición, nunca con la service role.
- Hay que hacer un ciclo de herramientas hasta que el modelo responda con texto, con un tope de 8 pasos.
- Aviso visible y una sola vez: en el nivel gratis, Google puede usar los datos para mejorar sus modelos.
- Manejar el error 429 del límite gratuito con un mensaje amable.

## Servidor MCP para Claude (`apps/mcp`)

- Servidor MCP remoto con transporte Streamable HTTP, desplegado gratis (en Vercel, como función en el mismo proyecto, o donde me recomiendes que sea gratis).
- Autenticación OAuth para que cada usuario conecte su propia cuenta desde Claude como conector personalizado. Puedes usar Supabase Auth como proveedor si es viable. Si no, propón la opción gratuita más simple y explícame las alternativas antes de implementar.
- Las herramientas son las del núcleo, ejecutadas con la sesión del usuario conectado.
- Escribe en el README los pasos para agregarlo en Claude como conector personalizado.

## Notificaciones

- `enviar-push.ts` va en `supabase/functions/enviar-push/index.ts`.
- Documenta cómo:
  - generar las claves VAPID,
  - configurar los secretos (`VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_CONTACTO`, `WEBHOOK_SECRET`),
  - crear el Database Webhook en INSERT de `notificaciones`,
  - activar pg_cron.
- Integra el contenido de `sw-notificaciones.js` en el service worker de la PWA. En el README avisa que, en iPhone, la PWA tiene que estar agregada a la pantalla de inicio para recibir notificaciones.

## Estructura de Supabase

- Pon `esquema_tareas.sql` como primera migración en `supabase/migrations/`.
- Agrega un archivo `seed.sql` con 2 usuarios de ejemplo, un proyecto compartido y una tarea con bloques mixtos.
- Genera los tipos de TypeScript con `supabase gen types`.

## Calidad

- Pruebas de RLS con pgTAP o con scripts SQL que comprueben:
  - un lector no puede editar,
  - un editor no puede compartir,
  - alguien sin acceso no ve nada,
  - no se puede asignar a alguien sin acceso,
  - no se pueden crear ciclos en los grupos.
- Pruebas unitarias de las acciones del núcleo con Vitest.
- ESLint y Prettier. Commits pequeños por fase.
- `.env.example` con todas las variables. Ningún secreto en el código.

## Fases sugeridas

1. Monorepo, Supabase local, migración, seed, tipos y pruebas de RLS.
2. `packages/core` con las acciones y sus pruebas.
3. UI: autenticación, árbol de grupos, lista de tareas y editor de bloques.
4. Tiempo real y compartir.
5. Notificaciones (bandeja, push web y pg_cron).
6. Chat con Gemini.
7. Servidor MCP con OAuth.
8. PWA (manifest, íconos, instalable), README de despliegue en Vercel y Supabase.

Al terminar cada fase, dime qué quedó hecho, cómo probarlo y qué decisiones tomaste.

Escribe el código y los comentarios en español. Los nombres de las tablas ya están en español; mantenlos así.
