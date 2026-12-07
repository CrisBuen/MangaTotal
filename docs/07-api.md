# 7. API

Todo bajo `/api`. Respuestas en JSON. La sesión va en una cookie firmada.

**Quién puede entrar sin cuenta lo decide `src/middleware.ts`**, no cada
ruta. La idea: los catálogos, fichas y la lectura o reproducción pública por
`GET`/`HEAD` (`lecturaPublica`) están abiertos incluso para visitantes (sin
guardar en servidor); todas las mutaciones de cuenta, biblioteca, progreso,
migración, importación, fuentes +18 y `/admin` exigen sesión (y rol/canal
permitido). Si agregás una ruta de catálogo público y no la sumás a
`PUBLIC_PREFIXES` o `PUBLIC_EXACT`, los visitantes reciben `401` — y con tu
sesión abierta se ve perfecto, así que es fácil no notarlo. Todas las
mutaciones pasan además por `origenPermitido()` (`src/lib/requestSecurity.ts`).

## 7.1 Cuenta

| Ruta | Qué hace |
|---|---|
| `POST /api/auth/register` | Crear cuenta (apodo, contraseña, fecha de nacimiento) |
| `POST /api/auth/login` | Entrar |
| `POST /api/auth/logout` | Salir |
| `GET /api/auth/me` | Datos de la sesión |
| `PATCH /api/auth/me` | Preferencias: `show_adult_content`, `preferred_reading_mode`, `anime_enabled`, etc. |
| `POST /api/auth/password` | Cambiar contraseña |
| `POST /api/auth/avatar` | Subir o borrar avatar |
| `POST /api/auth/email/send-verification` · `verify` | Enviar enlace de verificación y confirmar correo |
| `POST /api/auth/recovery/request` · `reset` | Pedir correo de recuperación y restablecer contraseña |

## 7.2 Catálogo propio

| Ruta | Notas |
|---|---|
| `GET /api/series` | Filtros: `type`, `search`, `favorites`, `tag`. Público |
| `GET /api/series/[slug]` | Ficha. Público |
| `GET /api/series/[slug]/chapters` | Capítulos. Público |
| `GET /api/chapters/[id]` · `/pages` | Un capítulo y sus páginas (`/pages` admite GET público en `lecturaPublica`) |
| `GET /api/images/[...path]` | Sirve la imagen. Público |
| `GET /api/tags` | Categorías. Acepta `?tipo=normal\|adult` |
| `GET /api/top-semanal` | Series destacadas de la semana. Público |
| `GET/POST/DELETE /api/favorites` | Favoritos |
| `GET/PUT /api/progress` · `GET /api/progress/continue` | Progreso propio |
| `GET /api/announcements` · `GET /api/noticias/externas` | Noticias propias y RSS de Somos Kudasai. Público |

Un visitante **nunca** recibe contenido +18, ni un usuario con
`show_adult_content` en `false`.

## 7.3 Fuentes externas

### Biblioteca e historial

| Ruta | Qué hace |
|---|---|
| `GET /api/externo/biblioteca` | Series guardadas (`saved: true`) |
| `GET /api/externo/biblioteca?todo=1` | Guardadas **e** historial. Lo usa el lector |
| `PUT /api/externo/biblioteca` | Guardar, o anotar avance |
| `DELETE /api/externo/biblioteca?source=&id=` | Sacar de la biblioteca |
| `GET /api/externo/historial` | Lo leído y no guardado (`saved: false`) |
| `POST /api/externo/historial` | Anota que se abrió un capítulo |
| `DELETE /api/externo/historial?source=&id=` | Sacar del historial |

El `PUT` de biblioteca tiene **dos comportamientos según venga o no
`title`**, y no es un descuido:

- **con `title`** → guardado a mano: crea o actualiza todo, y marca
  `saved: true`.
- **sin `title`** → aviso de avance a secas: solo toca la página y el
  capítulo de una fila que ya existe. Si no existe, `404`.

Sin esa separación, cada aviso de avance pisaba el título y la portada con
valores vacíos.

### Puentes hacia cada sitio

| Ruta | Fuente |
|---|---|
| `GET /api/externo/tmo?ruta=` | ZonaTMO. Devuelve su JSON tal cual |
| `GET /api/externo/leercapitulo?ruta=` | LeerCapítulo. HTML aligerado |
| `GET /api/externo/leercapitulo?accion=capitulo&ruta=` | Capítulo ya ordenado |
| `GET /api/externo/catharsis?accion=catalogo\|serie\|capitulo` | Catharsis World |
| `GET /api/externo/olympus/...` | Olympus (`series`, `series/[slug]`, `capitulo/[id]`, `filtros`) |
| `GET /api/externo/ehentai` · `[gid]/[token]` · `/paginas` | E-Hentai (+18, exige sesión y permiso adulto) |
| `GET /api/externo/hitomi` · `[id]` · `/paginas` | Hitomi.la (+18, exige sesión y permiso adulto) |
| `GET /api/externo/series` · `[id]` · `capitulos/[id]` | MangaDex |
| `GET /api/externo/buscar-todas` | Búsqueda agregada entre fuentes |
| `GET /api/externo/imagen` | Reintento/respaldo web de una imagen |
| `GET /api/externo/generos` | Géneros de MangaDex |
| `GET /api/externo/progreso` · `/migrar` · `/importar-mihon` | Progreso granular, migración entre fuentes e importación Mihon |

Todas aceptan `?fresco=1` para saltar la caché: es lo que usa el botón
**Actualizar**.

> Las rutas que devuelven direcciones de un solo uso (ZonaTMO, LeerCapítulo)
> se sirven con `no-store`. Cachearlas entrega imágenes rotas.

## 7.4 Anime y ruleta

| Ruta | Qué hace |
|---|---|
| `GET /api/anime` · `[id]` · `/arte` | Buscar y ver fichas (AniList) + arte para destacados |
| `GET/POST/DELETE /api/anime/lista` | Lo que sigue el usuario |
| `GET /api/anime/novedades` | Cuántos episodios le faltan ver |
| `GET /api/anime/jkanime` · `[slug]` · `[episode]` | Directorio, ficha y reproducción de JKAnime |
| `GET /api/anime/tioanime` · `[slug]` · `[episode]` | Directorio, ficha y reproducción de TioAnime |
| `GET /api/anime/mundodonghua` · `[slug]` · `[episode]` | Directorio, ficha y reproducción de MundoDonghua |
| `GET /api/anime/hentaitv` · `[slug]` · `[episode]` · `/origen/*` · `/subtitulo` | Directorio y reproducción HLS/subtítulos de HentaiTV (+18) |
| `GET/PUT/DELETE /api/anime/externo/biblioteca` | Anime externo guardado |
| `GET/DELETE /api/anime/externo/historial` | Historial de anime externo |
| `GET/PATCH /api/anime/externo/progreso` | Segundo visto por episodio externo |
| `GET /api/aleatorio` | Una serie al azar de cualquier fuente |

Las lecturas por `GET` de AniList, JKAnime, TioAnime y MundoDonghua están
permitidas para visitantes desde `src/middleware.ts` (`lecturaPublica`), salvo
en Google Play si aún no está habilitado el acceso animado. HentaiTV (+18),
las listas guardadas, el historial y el progreso siguen exigiendo sesión; en
Android además se valida `animeEnabled` (y correo verificado/términos en
Google Play) vía `src/lib/animeAcceso.ts`.

Las respuestas de reproducción no se cachean ni se persisten: las URLs de video
son efímeras y ninguna tabla guarda enlaces de stream ni iframes.

`/api/aleatorio` sortea la fuente y después la serie. Si una falla, prueba la
siguiente: la ruleta no se traba nunca. Acepta `?evitar=` para no repetir.

## 7.5 Soporte, analíticas y administración

`POST /api/soporte` (con adjuntos temporales en `/api/soporte/archivos`) envía
consultas por correo, `GET /api/estadisticas` entrega métricas de lectura del
usuario y `POST /api/analytics` registra presencia y aperturas anónimas.

Todo bajo `/api/admin/*` exige rol admin y está bloqueado en Google Play (lo
verifica `src/middleware.ts`).

| Ruta | Qué hace |
|---|---|
| `POST /api/admin/upload` · `/blob` | Subir un `.zip` |
| `GET /api/admin/upload/[jobId]` | Estado de esa subida |
| `GET/PATCH/DELETE /api/admin/users` · `[id]` | Usuarios |
| `POST /api/admin/users/[id]/recovery` | Generar recuperación asistida |
| `POST/PATCH/DELETE /api/announcements` · `[id]` | Noticias |
| `GET /api/admin/analiticas` · `/exportar` | Dashboard de analíticas y exportación CSV/Power BI |
