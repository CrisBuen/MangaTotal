# 9. Despliegue en Vercel

**https://www.mangatotal.com** — se despliega solo con cada push a
`main`. No hay paso manual.

Y las dos apps (Windows y Android) cargan **esta misma web**. Un cambio acá
llega a todo el mundo enseguida; romperla rompe las tres plataformas a la
vez.

El alias antiguo `https://manga-total.vercel.app` se mantiene asociado al
mismo proyecto mientras existan instalaciones anteriores a Android 1.9.0 o
Windows 1.17.0. Esas versiones más viejas podían apuntar a la dirección previa;
quitar el alias las dejaría sin web y sin camino de actualización.

Además, `vercel.json` fija la región **`gru1`** para las rutas de JKAnime y
guardado/progreso animado externo porque Cloudflare bloqueaba la salida de
`iad1`.

## 9.1 Qué corre en cada deploy

```
vercel-build = prisma generate && node scripts/prisma-migrate-deploy.mjs && next build
```

Las **migraciones se aplican solas**. Consecuencia directa: una migración
rota no rompe una parte, tumba el deploy entero y la web se queda en la
versión anterior.

## 9.2 Variables de entorno

Se configuran en Vercel → Settings → Environment Variables.

| Variable | Obligatoria | Para qué |
|---|---|---|
| `DATABASE_URL` | sí | Postgres de Neon. **La administra la integración de Neon**: es de solo lectura y se resincroniza sola |
| `DATABASE_URL_UNPOOLED` | sí en Vercel | Conexión directa de Neon usada exclusivamente por Prisma Migrate para que el bloqueo de migraciones no pase por el pool |
| `SESSION_SECRET` | sí | Firma la cookie de sesión. Mínimo 32 caracteres |
| `STORAGE_PROVIDER` | sí en Vercel | `local` \| `blob` \| `r2`. En Vercel **nunca `local`** |
| `BLOB_READ_WRITE_TOKEN` | si es `blob` | Vercel → Storage → Blob |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | si es `r2` | Cloudflare R2 |
| `R2_PUBLIC_URL` | no | URL pública opcional del bucket R2 |
| `RESEND_API_KEY` | sí para correos | API key secreta de Resend; nunca usar `NEXT_PUBLIC_` |
| `EMAIL_FROM` | sí para correos | Remitente de un dominio verificado, por ejemplo `MangaTotal <cuentas@mangatotal.com>` |
| `APP_PUBLIC_URL` | sí para correos | URL HTTPS usada en los enlaces de verificación y recuperación |
| `SUPPORT_EMAIL` | no | Destino de «Consulta y errores»; por defecto `nyckswork@gmail.com` |
| `NEXT_PUBLIC_GOOGLE_PLAY_URL` | no | Enlace público de la ficha de Google Play (si falta, muestra «Próximamente») |

Los adjuntos de soporte usan `BLOB_READ_WRITE_TOKEN` aunque el catálogo esté
en R2: se suben como blobs privados y temporales, y se borran al terminar el
envío.

El correo no funciona solo por desplegar el código. En Resend hay que
verificar el dominio, crear una API key y agregar las variables anteriores a
Production y Preview. Después se redespliega. Si faltan, Perfil muestra un
error explícito y no finge que envió una verificación.

`src/lib/env.ts` valida todo esto al arrancar y lanza un error **con nombre y
lugar** si falta algo. Eso es a propósito: sin esa validación, faltar una
variable daba un "server-side exception" genérico imposible de diagnosticar
desde los logs.

## 9.3 Las dos trampas de Postgres sin servidor propio

Están resueltas en `src/lib/db.ts`. **No simplificar ese archivo.**

**Una conexión por instancia.** Vercel levanta muchas instancias, cada una
vive poco y cada una abriría su propio grupo de conexiones. Con poca gente no
se nota; con tráfico, Postgres se queda sin conexiones y aparecen errores
intermitentes — los peores de diagnosticar, porque no se reproducen en
pruebas. Por eso se fuerza `connection_limit=1`.

**PgBouncer.** Si el endpoint de Neon lleva `-pooler`, hay un PgBouncer en
modo transacción delante, y Prisma necesita saberlo. Sin eso salen errores de
`prepared statement already exists`, también intermitentes y también solo con
tráfico.

Las dos cosas se ajustan **desde el código, no desde la variable de
entorno**, porque `DATABASE_URL` la maneja la integración de Neon: es de solo
lectura y se resincroniza sola cada vez que cambia la contraseña. Lo que se
ponga a mano en esa variable se pierde.

Las migraciones son la excepción: `scripts/prisma-migrate-deploy.mjs` usa
`DATABASE_URL_UNPOOLED` (o `POSTGRES_URL_NON_POOLING` en integraciones
antiguas) solamente durante `prisma migrate deploy`. Los bloqueos de sesión
de Prisma no deben ejecutarse a través del pool transaccional.

## 9.4 Almacenamiento de imágenes

Solo aplica al **catálogo propio**. Las imágenes de las fuentes externas se
cargan desde sus servidores y no pasan por acá.

- `r2` — **Cloudflare R2**. Es lo que se usa en producción para capítulos, portadas y avatares (`BLOB_READ_WRITE_TOKEN` se conserva como buzón temporal para `.zip` y adjuntos).
- `blob` — Vercel Blob (alternativa soportada y usada para adjuntos temporales).
- `local` — disco. Sirve en desarrollo. **En Vercel se pierde**: no hay disco persistente entre peticiones.

## 9.5 Quién puede entrar sin cuenta

Lo decide `src/middleware.ts`. La idea: **catálogos, fichas y lectura/anime
público (`lecturaPublica`) abiertos por `GET`/`HEAD`; cuenta, guardados,
progreso, +18 y `/admin` protegidos.**

Si agregás una ruta de API para el catálogo público y no la sumás a
`PUBLIC_PREFIXES` (o `PUBLIC_EXACT`), los visitantes reciben `401` y la pestaña
se ve rota solo para ellos — con la sesión abierta anda perfecto, así que es
fácil no darse cuenta.

## 9.6 Antes de hacer push

```bash
npx tsc --noEmit -p tsconfig.json
npx next build
```

`next build` es el que de verdad importa: encuentra cosas que el chequeo de
tipos deja pasar.

## 9.7 Cuando el deploy falla

1. Vercel → Deployments → el que falló → los logs.
2. Los sospechosos habituales, en orden:
   - una migración de Prisma que choca con lo que ya hay en la base
   - una variable de entorno que falta (el error dice cuál)
   - un error de tipos que no se corrió en local
3. Si la web quedó caída, **Redeploy del último deploy que funcionó** es más
   rápido que arreglar a las apuradas.

## 9.8 Lo que rompe el despliegue

- **Volver a SQLite** o guardar cualquier cosa en disco esperando que
  sobreviva.
- **Simplificar `src/lib/db.ts`.** Los dos ajustes parecen de más y no lo
  son.
- **Editar una migración ya aplicada en producción.** Se crea una nueva.
- **Cachear respuestas de fuentes que devuelven direcciones de un solo uso.**
- **Poner secretos en el repositorio.** Es público. Ver
  [`AGENTS.md`](../AGENTS.md).
