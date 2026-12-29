# ProDo — tareas colaborativas con IA

Tareas con bloques (texto, casillas, títulos, separadores), grupos anidables, etiquetas, compartir como lector o editor, asignaciones, recordatorios y notificaciones. Se puede manejar desde **Claude** (conector MCP) y desde **Gemini** (chat dentro de la app). Todo con planes gratuitos.

```
apps/web        Next.js (PWA) + ruta /api/chat (Gemini) + pantalla de consentimiento OAuth + APK con Capacitor
apps/mcp        Servidor MCP remoto (Streamable HTTP) protegido con OAuth de Supabase
packages/core   Acciones compartidas (Zod + Supabase), exportadas a MCP y a Gemini
supabase/       Migraciones, seed, pruebas RLS (pgTAP) y Edge Function enviar-push
entregables/    ProDo.apk (Android)
```

## 1. Desarrollo local

Requisitos: Node 22+, pnpm 10, Docker Desktop.

```bash
pnpm install
pnpm db:start          # Supabase local con la migración y el seed
pnpm db:test           # pruebas de RLS (pgTAP)
pnpm test              # Vitest: núcleo, MCP y flujo OAuth
cp apps/web/.env.example apps/web/.env.local   # pon la ANON_KEY que muestra `supabase status`
pnpm dev               # http://localhost:3000
```

Usuarios de ejemplo (seed): `ana@ejemplo.com` y `beto@ejemplo.com`. En local, el enlace mágico llega a Mailpit: http://127.0.0.1:54324.

Tipos de TypeScript: `pnpm db:tipos` (`supabase gen types`).

## 2. Supabase (producción, base de datos compartida)

ProDo vive en su propio esquema de Postgres, **`prodo`**, así que puede compartir el proyecto de Supabase con otras apps sin chocar con sus tablas. Las tablas y columnas son las del esquema original. No se crea ningún trigger en `auth.users`, así que los registros de las otras apps no se ven afectados. El perfil de ProDo se crea la primera vez que el usuario entra a la app, y solo quienes usan ProDo aparecen al compartir.

> Los usuarios (`auth.users`) sí son los mismos para todas las apps del proyecto: alguien con cuenta en otra app puede entrar a ProDo con el mismo correo.

**Opción rápida (SQL Editor):** pega y ejecuta `esquema_tareas.sql` (es igual a `supabase/migrations/20261213000000_esquema_tareas.sql`). Ejecútalo una sola vez; si lo vuelves a correr, falla porque los tipos ya existen.

**Exponer el esquema (obligatorio):** Project Settings → Data API → **Exposed schemas** → agrega `prodo` → Guardar. Sin esto la app recibe "schema must be one of the following".

1. Crea un proyecto en https://supabase.com.
2. (Alternativa al SQL Editor) Enlaza y sube las migraciones:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
3. **pg_cron**: Database → Extensions → activa `pg_cron` si no lo está (la migración programa `prodo-enviar-recordatorios` cada minuto). Compruébalo con `select jobname from cron.job;`.
4. **Auth → URL Configuration**:
   - Site URL: `https://<tu-app>.vercel.app`
   - Redirect URLs: `https://<tu-app>.vercel.app/**` y `com.prodo.app://login` (para el APK).
5. **Google**: Auth → Providers → Google, con un cliente OAuth de Google Cloud (redirect `https://<ref>.supabase.co/auth/v1/callback`).
6. **Enlace mágico con código** (para el APK): Auth → Email Templates → Magic Link, agrega `{{ .Token }}` al correo para que también llegue el código de 6 dígitos.
7. **Servidor OAuth (para Claude)**: Auth → OAuth Server → activar, ruta de autorización `/oauth/consent` y permitir **registro dinámico de clientes**.

## 3. Notificaciones push

1. Genera las claves VAPID:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Configura los secretos de la Edge Function:
   ```bash
   npx supabase secrets set VAPID_PUBLIC=<pública> VAPID_PRIVATE=<privada> \
     VAPID_CONTACTO=mailto:tu-correo@ejemplo.com WEBHOOK_SECRET=<texto-largo-al-azar>
   npx supabase functions deploy enviar-push --no-verify-jwt
   ```
3. **Database Webhook**: Database → Webhooks → _Create a new hook_
   - Esquema `prodo`, tabla `notificaciones`, evento **INSERT**
   - Tipo: Supabase Edge Function → `enviar-push`, método POST
   - Header `x-webhook-secret: <WEBHOOK_SECRET>`
4. En la web, pon la clave pública en `NEXT_PUBLIC_VAPID_PUBLIC` y en la app toca **Ajustes → Activar notificaciones**.

> **iPhone**: las notificaciones solo funcionan si la PWA está **agregada a la pantalla de inicio** (Safari → Compartir → Agregar a inicio) y se abre desde ahí.
>
> **APK de Android**: la campanita y el tiempo real funcionan, pero el push con la app cerrada necesitaría Firebase (FCM). Para push en Android usa la PWA instalada desde Chrome.

## 4. Web en Vercel (Hobby)

1. Importa el repo en Vercel con **Root Directory = `apps/web`** (framework Next.js; Vercel detecta pnpm).
2. Variables de entorno:
   | Variable                        | Valor                                          |
   | ------------------------------- | ---------------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`      | `https://<ref>.supabase.co`                    |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clave anon/publishable                         |
   | `NEXT_PUBLIC_VAPID_PUBLIC`      | clave VAPID pública                            |
   | `GEMINI_API_KEY`                | de https://aistudio.google.com/apikey (gratis) |
   | `GEMINI_MODELO`                 | opcional; por defecto `gemini-flash-latest`    |
3. Despliega. La PWA se instala desde el navegador (Chrome: "Instalar app").

**Chat con Gemini**: usa el nivel gratuito; la app muestra una vez el aviso de que Google puede usar esos datos para mejorar sus modelos. Si se alcanza el límite (429) se muestra un mensaje amable.

## 5. Servidor MCP para Claude

Va en **el mismo proyecto de Vercel** que la web: la ruta `/mcp` (y `/.well-known/...`) de `apps/web` usa la lógica de `apps/mcp/src/nucleo.ts`. No hace falta un segundo proyecto.

**Cómo funciona la autenticación**: el MCP responde 401 con `WWW-Authenticate` apuntando a `/.well-known/oauth-protected-resource`, que indica que el servidor de autorización es **Supabase Auth** (`https://<ref>.supabase.co/auth/v1`). Claude se registra solo (registro dinámico), el usuario inicia sesión en ProDo y aprueba en `/oauth/consent`, y Claude recibe un token de ese usuario. El MCP crea el cliente de Supabase con ese token, así que **RLS aplica los mismos permisos que en la app**.

### Agregarlo en Claude como conector personalizado

1. En Claude (web o escritorio): **Configuración → Conectores → Agregar conector personalizado**.
2. Nombre: `ProDo`. URL: `https://<tu-app>.vercel.app/mcp` (en producción: `https://prodo-one.vercel.app/mcp`).
3. Toca **Conectar**: se abre ProDo; inicia sesión y toca **Permitir**.
4. En un chat, activa el conector y pide, por ejemplo: _"Crea en ProDo una tarea para el viernes con una lista: comprar pintura, pinceles y lienzo"_.

### Varias cuentas de ProDo en el mismo Claude

Cada conector queda unido a una cuenta de ProDo. Para usar otra cuenta, agrega un segundo conector con otra URL: `/mcp/<alias>` (letras, números o guiones), por ejemplo `https://prodo-one.vercel.app/mcp/lili`. Es el mismo servidor; solo cambia la URL. Al conectarlo, en la pantalla de permiso toca **Usar otra cuenta de ProDo** e inicia sesión con la otra cuenta. En cada chat activa solo el conector de la cuenta que quieras usar.

### Cuentas vinculadas: actuar en otra cuenta con un solo conector

Permite pedirle a Claude, por ejemplo, _"en la cuenta de lili, crea una tarea"_. Se vincula una sola vez desde **Ajustes → Cuentas vinculadas**:

1. Quien quiere actuar en otra cuenta toca **Generar código** y se lo pasa a la otra persona. El código vence en 10 minutos y sirve una sola vez.
2. La dueña de la cuenta inicia sesión en la suya, lo escribe en **Me pasaron un código**, toca **Revisar** (ve quién tendrá acceso y qué podrá hacer) y **Aceptar**.

- El vínculo va en una sola dirección; para el sentido contrario se crea otro. Cualquiera de los dos puede desvincular, con efecto inmediato. No se guardan contraseñas ni tokens de la otra persona.
- Cada cuenta tiene un alias editable (**Mi alias**); quien accede puede ponerle otro solo para sí.
- Con vínculos, cada herramienta necesita la cuenta: si no se indica, no se ejecuta nada y Claude pregunta (`listar_cuentas` muestra los alias). La respuesta dice en qué cuenta se actuó. Sin vínculos todo funciona como siempre, y el chat con Gemini actúa siempre en la cuenta propia.
- La dueña ve en **Actividad en mi cuenta** quién hizo qué y cuándo.
- Requiere la migración `supabase/migrations/20261228000000_cuentas_vinculadas.sql`, aplicada antes de publicar la web. Si Claude no muestra `listar_cuentas`, desconecta y vuelve a conectar el conector.

El `<alias>` de la URL `/mcp/<alias>` (sección anterior) no tiene relación con estos alias.

Alternativas si no se quisiera usar Supabase como proveedor OAuth: un proveedor externo gratuito (Auth0 o Stytch, con planes gratis limitados) o implementar el servidor OAuth dentro del propio MCP con `mcpAuthRouter` del SDK; ambas son más trabajo y añaden otra cuenta de usuario.

Local: `pnpm --filter @prodo/mcp dev` → `http://localhost:3001/mcp`.

## 6. APK de Android

```bash
pnpm apk     # genera entregables/ProDo.apk
```

Necesita Android SDK (Android Studio) y JDK 21. Para que el APK traiga tu servidor ya configurado, crea `apps/web/.env.apk`:

```
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<clave anon>
NEXT_PUBLIC_API_URL=https://<tu-app>.vercel.app
```

Sin ese archivo, el APK pide la URL y la clave de Supabase la primera vez que se abre. El APK generado es de _debug_ (firmado con la clave de depuración): se instala directamente activando "Instalar apps desconocidas". Para Play Store habría que firmarlo con una clave propia (`assembleRelease`).

## Pruebas incluidas

- `supabase/tests/rls_test.sql`: un lector no puede editar, un editor no puede compartir, alguien sin acceso no ve nada, no se puede asignar a alguien sin acceso, no hay ciclos en grupos.
- `packages/core/test`: registro de acciones, formatos MCP/Gemini, validación Zod e integración contra Supabase local.
- `apps/mcp/test`: MCP de punta a punta y flujo OAuth completo (registro dinámico, consentimiento, token).
