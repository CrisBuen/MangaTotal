# MangaTotal en Vercel

Notas de arquitectura y despliegue en Vercel + Postgres (Neon) + Cloudflare R2 /
Vercel Blob. La migración inicial desde SQLite y disco local (`storage/`) **ya
está aplicada en producción**; las secciones históricas de migración abajo se
conservan como referencia.

## Por qué falla sin base/almacenamiento externo

Vercel usa funciones efímeras sin disco persistente: no sirve SQLite ni guardar
imágenes en `storage/`. Además hay que configurar `DATABASE_URL` y
`SESSION_SECRET`; si falta alguna variable obligatoria, `src/lib/env.ts` lanza
un mensaje explícito en los logs de Vercel.

El digest del navegador no reemplaza los logs de Vercel. Revisar siempre el primer error de la funcion.

## Regla de conservacion

No cambiar el diseno, las rutas publicas, los componentes visuales, los flujos de lectura ni los nombres de los campos salvo lo imprescindible para cambiar la persistencia. Hacer un commit de respaldo y validar cada cambio con `npm run build`.

## Arquitectura de produccion

- Vercel para Next.js y Route Handlers.
- Postgres gestionado (Neon, Supabase, Vercel Postgres u otro compatible con Prisma).
- Almacenamiento de objetos (Vercel Blob, S3/R2 o Supabase Storage) para paginas, portadas y avatares.
- Variables de entorno configuradas en Vercel para Production, Preview y Development.

No subir `.env`, `.env.local`, `lector-total.db`, `node_modules`, `.next` ni `storage/`. La biblioteca local debe migrarse al almacenamiento de objetos.

## Migracion de Prisma

Cambiar solo el datasource a Postgres:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

Revisar las migraciones para Postgres sin borrar modelos, tablas, relaciones ni datos. En Vercel usar `npx prisma migrate deploy`, nunca `migrate dev`. Mantener el cliente reutilizable de `src/lib/db.ts`.

Si se necesita SQLite para desarrollo local, separar la configuracion de desarrollo de la de produccion. No usar SQLite como base principal en Vercel.

## Migracion de archivos

Las rutas que hoy usan `fs.writeFile`, `fs.mkdir` o `fs.rm` deben usar un adaptador de almacenamiento de objetos. Mantener las claves relativas guardadas en la base, por ejemplo:

- `series/<slug>/cover.jpg`
- `series/<slug>/<chapter>/0001.png`
- `avatars/<user-id>.<extension>`

El adaptador debe soportar subir, leer/servir, eliminar y obtener URL. Mantener las rutas API y la UI existentes. La ingesta debe conservar orden numerico, ancho, alto, checksum e `IngestionJob`. Si los ZIP superan el limite de una funcion, mover el procesamiento a un job sin cambiar el dashboard.

## Variables de entorno actuales

```env
DATABASE_URL="postgresql://...-pooler..."
DATABASE_URL_UNPOOLED="postgresql://..."
SESSION_SECRET="cadena-larga-aleatoria-de-al-menos-32-caracteres"
STORAGE_PROVIDER="r2"
R2_ACCOUNT_ID="..."
R2_ACCESS_KEY_ID="..."
R2_SECRET_ACCESS_KEY="..."
R2_BUCKET="..."
# R2_PUBLIC_URL="..." (opcional)
BLOB_READ_WRITE_TOKEN="..." # usado también como buzón temporal para .zip y adjuntos de soporte
RESEND_API_KEY="..."
EMAIL_FROM="MangaTotal <cuentas@mangatotal.com>"
APP_PUBLIC_URL="https://www.mangatotal.com"
SUPPORT_EMAIL="nyckswork@gmail.com"
NEXT_PUBLIC_GOOGLE_PLAY_URL=""
```

> Nota: `vercel.json` fija la región **`gru1`** para las funciones de JKAnime y
> biblioteca/progreso animado externo porque Cloudflare bloqueaba la salida
> desde `iad1`. Ver `docs/09-despliegue-vercel.md`.

### DATABASE_URL: usar la direccion con pooler

En Vercel cada peticion puede caer en una instancia distinta, y cada una abre
su propia conexion contra Postgres. Con poca gente no se nota. Con trafico se
agotan las conexiones y empiezan errores intermitentes, que aparecen justo el
dia que llega la gente y son de los mas dificiles de diagnosticar.

En Neon hay dos direcciones para la misma base. Hay que usar **la que lleva
`-pooler` en el host**:

```
  sirve       ...@ep-algo-123456-pooler.us-east-2.aws.neon.tech/...
  no sirve    ...@ep-algo-123456.us-east-2.aws.neon.tech/...
```

Se copia desde el panel de Neon, en *Connection string*, marcando la opcion
de conexion agrupada (*Pooled connection*).

Si falta, la app funciona igual pero deja un aviso en los registros de Vercel
al arrancar: `[base de datos] DATABASE_URL no parece la direccion con pooler`.

**Si se usa la integracion de Neon en Vercel**, esa variable la administra la
integracion: aparece con el icono de Neon, es de solo lectura y se
resincroniza sola cada vez que se cambia la contraseña del rol. No se puede
editar a mano, y no hace falta.

Por eso los parametros que Prisma necesita los pone el codigo al arrancar,
solo cuando corre en Vercel (`src/lib/db.ts`):

- `connection_limit=1` — una conexion por instancia.
- `pgbouncer=true` — solo si el host lleva `-pooler`. Sin esto aparecen
  errores de *prepared statement already exists*, intermitentes y solo con
  trafico.

Lo que ya venga puesto a mano en la direccion se respeta.

Tras cambiar la contraseña en Neon hay que **redesplegar** en Vercel: las
variables se resincronizan solas, pero el despliegue que esta corriendo sigue
con la anterior hasta que se rehace.

Los nombres del proveedor pueden variar, pero el codigo debe validar las variables. Nunca poner secretos en el codigo, README, commits ni variables `NEXT_PUBLIC_`.

## Configuracion de Vercel

- Framework Preset: Next.js.
- Root Directory: raiz del repositorio.
- Install Command: `npm install`.
- Build Command: `npm run build` (en Vercel corre `vercel-build`, que ejecuta `prisma generate`, `node scripts/prisma-migrate-deploy.mjs` usando `DATABASE_URL_UNPOOLED` y `next build`).
- No usar `next export`.

## Lista de comprobación histórica de migración (referencia)

- [ ] Revisar logs de Vercel y localizar el primer error real.
- [ ] Confirmar `DATABASE_URL` y `SESSION_SECRET` en Production.
- [ ] Migrar SQLite a Postgres conservando modelos y relaciones.
- [ ] Migrar `storage/` a almacenamiento de objetos persistente.
- [ ] Mantener API, UI y diseño.
- [ ] Ejecutar `npx prisma generate` y `npx prisma migrate deploy`.
- [ ] Ejecutar `npm run build` sin errores.
- [ ] Probar inicio, biblioteca, login, registro, lectura, favoritos, perfil, avatar, admin e ingesta de un ZIP pequeño.
- [ ] Probar primero un Preview Deployment.
- [ ] Confirmar que Git no contiene secretos, SQLite ni mangas.

## Orden recomendado

1. Crear Postgres y el bucket/Blob.
2. Migrar Prisma y probar localmente con las variables nuevas.
3. Crear el adaptador y migrar ingesta, imagenes y avatares.
4. Configurar variables de Vercel.
5. Desplegar Preview y revisar logs.
6. Migrar `lector-total.db` y `storage/` con un script verificable.
7. Comprobar conteos, portadas y paginas antes de Production.

Los datos locales no se suben al repositorio porque estan ignorados por Git. No borrar los originales hasta verificar el Preview.
