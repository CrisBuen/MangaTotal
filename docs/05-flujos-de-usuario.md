# 5. Flujos de usuario

## 5.1 Quién ve qué

No se fuerza el login: se entra y se mira. La regla general es **lectura y
catálogos públicos abiertos por GET; biblioteca en la nube, progreso
sincronizado, fuentes +18 y administración exigen cuenta**.

| | Visitante | Con cuenta | Admin |
|---|---|---|---|
| Ver catálogos (propio y externos) | ✅ | ✅ | ✅ |
| Ver fichas y leer capítulos / anime público (`JKAnime`, `TioAnime`, `MundoDonghua`) | ✅ (avance local en navegador) | ✅ | ✅ |
| Guardar en biblioteca, historial en la nube, migrar e importar | ❌ | ✅ | ✅ |
| Contenido +18 (`E-Hentai`, `Hitomi.la`, `HentaiTV`, series propias +18) | ❌ nunca | Según su preferencia (bloqueado en Play) | Según su preferencia (bloqueado en Play) |
| Subir capítulos, usuarios, noticias, analíticas | ❌ | ❌ | ✅ (bloqueado en Play) |

El +18 y el panel de administración se filtran en el servidor, no solo
escondiendo botones en la interfaz.

## 5.2 Entrada dual (`/`) y Biblioteca

La portada `/` (`ExperienceEntry.tsx`) presenta la cuenta activa (si hay
sesión) y el selector entre **Lectura** (`/lectura`) y **Anime** (`/explorar`),
cada uno con navegación contextual propia.

En `/biblioteca` conviven tres bibliotecas con selector arriba:

- **Series de lectura** — lo que se lee (propio + fuentes externas).
- **AnimeList** — seguimiento informativo de AniList.
- **Anime animado** — series guardadas desde fuentes externas reproducibles.

Dentro de «Series de lectura», las pestañas son **Todo**, **Normal**, **+18**
(solo si la persona lo activó y no usa Google Play) y **Favoritos**. Incluye
cola persistente de actualización por lotes (`ActualizacionesBiblioteca.tsx`),
filtros, ordenamientos y modos de vista.

Secciones, en orden:

1. **Historial** — las series que abrió a leer y no llegó a guardar. Aparece
   solo si hay algo.
2. **Continuar leyendo** — lo que tiene guardado y empezado.
3. **Categorías** — solo dentro de **Normal** o **+18**, nunca en "Todo".
   Esto es a propósito: en "Todo" quedaban a la vista las categorías del +18,
   que no corresponde. Cada pestaña muestra las suyas.
4. El catálogo.

## 5.3 Historial: cuándo se anota

**Al tocar un capítulo, no al mirar la serie.** Entrar a una ficha y volverse
no deja rastro.

Se anota desde la ficha (`anotarHistorial`), no desde el lector, porque la
ficha ya tiene el título y la portada a mano y no hace falta pedirlos otra
vez.

Cuando después se guarda esa serie, **la fila es la misma**: cambia de lado y
no se pierde por dónde iba ([`03`](03-base-de-datos.md)).

## 5.4 Explorar, navegación y scroll estilo Mihon

Explorar (`/explorar`) tiene dos secciones internas: **Sección de lectura**
(MangaDex, Olympus, ZonaTMO, Ikigai solo en apps, Catharsis World,
LeerCapítulo, y +18 opcionales E-Hentai y Hitomi.la) y **Sección animada**
(JKAnime, TioAnime, MundoDonghua y +18 opcional HentaiTV). Cambiar entre ellas
no abandona Explorar.

La sección animada está siempre visible en web y Windows. En Android se oculta
hasta activarla desde **Ajustes → Seguridad y privacidad** (y verificar correo
/ aceptar términos si es Google Play). AniList vive en `/anime` y permanece
disponible en todas las plataformas.

La fuente Ikigai de lectura aparece **solo en las apps**, porque su sitio
bloquea a los servidores.

Cada pestaña tiene sus propios filtros, búsqueda por título y un botón
**Actualizar** que salta la caché. Además, cambiar de página (`p=2, 3...`),
filtro, orden o fuente registra entradas reales en el historial (`pushState` /
`popstate`) mediante `navegacionEstado.ts` y `NavigationTracker.tsx`: al usar
el botón o gesto Atrás vuelve página a página en vez de salir de golpe, y al
entrar a una ficha y retroceder restaura la posición exacta del scroll guardada
en `sessionStorage` una vez renderizadas las tarjetas.

## 5.5 Aleatorio

Una ruleta. Sortea una fuente, después una serie, y muestra la ficha con
"Ver esta" y "Otra". La portada de la siguiente se precarga mientras se mira
la actual, así en una conexión mala no parpadea.

Si una fuente está caída prueba con la siguiente, así que nunca se traba.

## 5.6 Anime

En web y Windows la sección animada viene visible desde **Explorar**; en Android
viene oculta y se habilita en **Ajustes → Seguridad y privacidad** (en Google
Play requiere también correo verificado y aceptación de términos).

Incluye **JKAnime**, **TioAnime**, **MundoDonghua** y **HentaiTV** (+18
opcional). Al tocar un episodio se abre `JkanimePlayer.tsx` en modo
reproductor (horizontal automático en Android):

- **JKAnime**: reproduce streams nativos HLS temporal (`Tengu`, `Desu`, `Magi`)
  con `hls.js` o embeds alternativos (`VOE`, `Streamwish`, `Mega`, etc.) sin
  `sandbox` restrictivo que rompa los players oficiales, con failover automático
  si `Desu`/`Magi` fallan o están bloqueados por el ISP.
- **TioAnime**: embeds verificados de `VOE`, `Mega` y `YourUpload`.
- **MundoDonghua**: embeds verificados de `VOE`, `StreamWish`, `VidHide` y
  `Filemoon` (con comprobación previa de enlaces eliminados o bloqueados).
- **HentaiTV (+18)**: HLS con calidades y subtítulos mediante
  `hentaitvPuente.ts`.

En HLS el reproductor recuerda el segundo exacto; en embeds externos mide el
tiempo transcurrido en pantalla con sincronización periódica. Todas las URLs
de video son efímeras y nunca se persisten ni retransmiten desde MangaTotal.

**Guardar en biblioteca** (`ExternalAnime`) está separado de AnimeList y de
lecturas. Si ya se miró un episodio, la tarjeta muestra **Retomar ep. N ·
minuto**. AniList (`/anime`) queda como catálogo informativo y seguimiento.

## 5.7 Otros destinos y Administración

- **`/migrar` y Ajustes**: migración de series y progreso entre fuentes
  (`/migrar`, también accesible desde **Más → Fuentes de lectura** o **Migrar
  obra** en cada ficha), e importador de respaldos de Mihon en **Ajustes**.
- **`/mas`, `/fuentes`, `/noticias`, `/consulta`, `/perfil`, `/estadisticas`**:
  accesos secundarios, listado de fuentes, noticias propias + Somos Kudasai,
  formulario de consulta/errores con adjuntos, gestión de correo verificado,
  contraseña, avatar y descargas oficiales (EXE / APK / Play).
- **`/admin`**: subir capítulos propios en `.zip`, administrar series y usuarios
  (incluida recuperación asistida), publicar noticias y consultar analíticas
  anónimas + exportación CSV (`/admin/analiticas`, bloqueado en Google Play).
