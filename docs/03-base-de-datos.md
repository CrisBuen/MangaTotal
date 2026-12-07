# 3. Base de datos

**Postgres en Neon**, con Prisma 6. El esquema está en
`prisma/schema.prisma` y las migraciones en `prisma/migrations/`.

> Documentación vieja habla de SQLite. Ya no: Vercel no guarda archivos entre
> peticiones, así que un `.db` en disco se pierde. El archivo
> `lector-total.db` que queda en la raíz es del proyecto original y no se usa.

## 3.1 Cómo se relacionan

```mermaid
erDiagram
    User ||--o{ ReadingProgress : "va por"
    User ||--o{ Favorite : "marca"
    User ||--o{ ExternalSeries : "guarda / leyó"
    User ||--o{ AnimeEntry : "sigue"
    User ||--o{ ExternalAnime : "guarda"
    Series ||--o{ Chapter : "tiene"
    Series }o--o{ Tag : "se clasifica con"
    Chapter ||--o{ Page : "tiene"
```

Hay tres mundos principales de contenido (que no se cruzan en la base) más
cuatro bloques de soporte (cuenta/seguridad, analíticas, etiquetas/avisos e
ingesta):

- **Catálogo propio**: `Series → Chapter → Page`, con `ReadingProgress` y
  `ReadChapter`.
- **Lecturas externas**: `ExternalSeries` + `ExternalChapterProgress`. No hay
  capítulos ni páginas de terceros guardados: se piden al sitio de origen cada
  vez.
- **Anime externo**: referencias guardadas en `ExternalAnime` y
  `ExternalAnimeEpisodeProgress`; las fichas, episodios y reproducción siguen
  viniendo de cada proveedor.
- **Soporte**: `User`, `AccountToken`, `AuthRateLimit`, `AnalyticsPresence`,
  `AnalyticsEvent`, `Tag`, `Favorite`, `Announcement` e `IngestionJob` (19
  modelos en total).

## 3.2 Los modelos

### `User`
Cuenta. Lo que importa fuera de lo obvio:

- `email` / `emailVerifiedAt` — correo opcional para verificación y
  recuperación de cuenta vía Resend. En Google Play también se exige correo
  verificado para habilitar la sección animada.
- `sessionVersion` — incrementa al cambiar contraseña o revocar sesiones para
  invalidar cookies anteriores.
- `showAdultContent` — si es `false`, nunca se le muestra contenido +18. Un
  visitante sin sesión cuenta como `false`.
- `animeEnabled` / `animeTermsAcceptedAt` — en Android activa la sección
  animada (`JKAnime`, `TioAnime`, `MundoDonghua`; en Google Play exige además
  aceptar los términos y tener correo verificado). Web, Windows y AniList no
  dependen de estas columnas. No reemplaza ni implica `showAdultContent`.
- `preferredReadingMode` — `cascade` (webtoon, scroll vertical) o `rtl`
  (manga, página por página de derecha a izquierda).
- `isAdmin` — habilita `/admin` y las rutas `/api/admin/*`.

### `AccountToken` y `AuthRateLimit`
Soporte de autenticación y seguridad de cuenta.

- `AccountToken` guarda tokens de un solo uso para verificar correo y recuperar
  contraseña (solo su hash SHA-256, nunca el token enviado en claro).
- `AuthRateLimit` lleva contadores de intentos con clave HMAC para limitar
  abusos sin guardar IP ni apodo en texto plano (sus consultas usan
  `pg_advisory_xact_lock(...) IS NULL`, ver [`AGENTS.md`](../AGENTS.md)).

### `Series`, `Chapter`, `Page`, `ReadingProgress`, `ReadChapter`
El catálogo propio, lo que sube el administrador.

- `Series.type` — `normal` o `adult`. Es el filtro de +18.
- `Series.slug` — único; es lo que va en la URL.
- `Page.filePath` — clave relativa en almacenamiento según `STORAGE_PROVIDER`.
- `Page.width` / `height` — se guardan al subir. El lector los usa para
  reservarle el hueco exacto a cada página antes de que cargue.
- `ReadingProgress.readThroughNumber` — conserva el atenuado de capítulos
  anteriores al marcador heredado; los capítulos nuevos leídos uno por uno se
  guardan en `ReadChapter`.

### `ExternalSeries` y `ExternalChapterProgress` — el modelo con más trampa
Una fila por (usuario, fuente, serie) en `ExternalSeries` más un registro por
capítulo en `ExternalChapterProgress`. Guarda **referencias**, nunca contenido.

| Campo | Para qué |
|---|---|
| `source` | `mangadex`, `olympus`, `tmo`, `ikigai`, `leercapitulo`, `catharsis`, `ehentai`, `hitomi` |
| `externalId` | El identificador de esa serie **en su sitio** |
| `lastChapterId` / `lastChapterName` | Por qué capítulo va |
| `lastPageNumber` | Y por qué página dentro de ese capítulo |
| `readThroughNumber` | Conserva el marcado de capítulos previos al historial por capítulo (`ExternalChapterProgress`) |
| `saved` | **`true` = biblioteca, `false` = historial** |

Dos cosas que hay que saber:

**`saved` separa biblioteca de historial.** Son las mismas filas. Cuando
alguien abre un capítulo de una serie que no tenía guardada, se crea la fila
con `saved: false` y aparece en Historial. Si después la guarda, la misma
fila pasa a `saved: true` y se mueve a la biblioteca **sin perder por dónde
iba**. Por eso son una tabla y no dos.

**`externalId` no siempre es un id suelto.** Algunas fuentes necesitan más de
un dato para armar la URL, y se guardan juntos separados por `/`:

- ZonaTMO: `tipo/id/slug`
- LeerCapítulo: `id/slug`
- E-Hentai: `gid/token`
- El resto: el id o slug según la fuente

Quien arma las URLs a partir de eso es `src/lib/externas.ts`
(`fichaHref` y `capituloHref`). **Si agregás una fuente, va ahí**, no en cada
página.

### `AnimeEntry`
Seguimiento de anime contra AniList. `anilistId` es el id de allá. **No hay
video**: solo cuántos episodios lleva vistos.

### `ExternalAnime` y `ExternalAnimeEpisodeProgress`
Anime reproducible guardado desde fuentes externas (`source`: `jkanime`,
`tioanime`, `mundodonghua`, `hentaitv`). Conserva la fuente, su
identificador, el slug y metadatos de la ficha; nunca direcciones de video.
Está separado de `AnimeEntry` para que AniList y Anime animado no mezclen
conceptos. Las rutas internas se arman en `src/lib/animeExternos.ts`.

`saved` separa una tarjeta guardada de una serie que quedó solamente en el
historial. Los campos `lastEpisode*` indican qué retomar.
`ExternalAnimeEpisodeProgress` guarda posición, duración y estado completado
por episodio (sin guardar manifiestos, tokens, iframes ni URLs de video).

### `AnalyticsPresence` y `AnalyticsEvent`
Métricas anónimas usadas por el panel administrativo (`/admin/analiticas`).
No guardan usuario, apodo, IP ni la URL/obra exacta: solo `visitorId`
anónimo, `section`, `source`, `platform` y una clave de deduplicación
(`dedupeKey`) para no inflar recargas repetidas.

### `Tag`, `Favorite`, `Announcement`, `IngestionJob`
Categorías del catálogo propio, favoritos, las noticias que publica el
administrador, y el registro de cada `.zip` subido (con su estado y el error
si falló).

## 3.3 Migraciones

En Vercel corren **solas** en cada deploy, porque `vercel-build` es:

```
prisma generate && node scripts/prisma-migrate-deploy.mjs && next build
```

Esto significa dos cosas importantes:

1. **Un cambio de esquema se aplica al hacer push.** No hay paso manual.
2. **Una migración rota tumba el deploy entero**, no solo la parte nueva.

Para crear una migración:

```bash
npx prisma migrate dev --name algo_descriptivo
```

Y revisar el `.sql` que genera antes de subirlo. Nunca editar una migración
que ya se aplicó en producción: crear una nueva.
