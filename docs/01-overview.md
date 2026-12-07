# 1. Qué es MangaTotal

## 1.1 En una frase

Una biblioteca de manga, manhwa, manhua, doujinshi y anime que junta **el catálogo propio** (lo
que sube el administrador) con **el de ocho sitios externos de lectura, cuatro de anime y noticias** que dieron
permiso por escrito, todo con el mismo lector, el mismo reproductor y progreso sincronizado.

Vive en **https://www.mangatotal.com** y se distribuye además como app de
**Windows** y de **Android**.

## 1.2 Cómo llegó a ser esto

El proyecto nació como "Lector Total": una app privada, autoalojada en la PC
del dueño, con SQLite, para leer capítulos propios exportados en `.zip`.

Hoy es otra cosa:

| Antes | Ahora |
|---|---|
| Autoalojado en una PC | Vercel, público |
| SQLite (un archivo) | Postgres en Neon |
| Solo capítulos propios | Propios + 8 fuentes externas de lectura + 4 de anime |
| Solo web | Web + Windows (Tauri) + Android (Capacitor) |

Si encontrás documentación o comentarios que hablen de SQLite, de "tu propia
PC" o de "Lector Total", **están viejos**. La verdad está en el código y en
estos documentos.

## 1.3 Qué hace

- **Biblioteca propia**: el administrador sube capítulos en `.zip` y quedan
  como series navegables.
- **Fuentes externas de lectura**: MangaDex, Olympus, ZonaTMO, Ikigai,
  Catharsis World, LeerCapítulo, y de forma opcional para mayores (+18)
  E-Hentai y Hitomi.la. Se consultan e integran en MangaTotal con el mismo
  lector (salvo cuando una fuente cierra su lector web con anti-bot, en cuyo
  caso enlaza al capítulo oficial y permite migrar la obra).
- **Progreso unificado**: en qué capítulo y en qué página vas, sea la serie
  propia o externa (tanto en cuenta como en almacenamiento local para
  invitados), además de historial de capítulos leídos y botón flotante
  para continuar desde el punto exacto.
- **Historial**: las series que abriste a leer y no llegaste a guardar.
- **Migración e importación**: `/migrar` para pasar una obra y su progreso
  entre fuentes, e importador de respaldos de Mihon en **Ajustes**.
- **Descarga de capítulos**: descarga directa a disco en Windows/web y
  almacenamiento nativo en Android para capítulos de fuentes soportadas.
- **Anime**: directorio, fichas y reproducción integrada de **JKAnime**,
  **TioAnime**, **MundoDonghua** y **HentaiTV** (+18 opcional), usando el
  reproductor HLS (`hls.js`) o embeds oficiales de cada proveedor, más el
  seguimiento en **AniList**. Web y Windows lo tienen disponible por defecto;
  en Android requiere activarlo en **Ajustes → Seguridad y privacidad** (y en
  Google Play también verificar correo y aceptar sus condiciones).
- **Noticias**: avisos del administrador y feed RSS de **Somos Kudasai**.
- **Aleatorio**: una ruleta que sortea entre las fuentes disponibles.

## 1.4 Qué NO hace, a propósito

- **No aloja imágenes ni videos de las fuentes externas.** Las portadas, las
  páginas y los segmentos/reproductores de video se cargan siempre desde los
  servidores de cada sitio o sus embeds oficiales. MangaTotal solo guarda
  identificadores, metadatos públicos y progreso (capítulo/página/minuto).
- **No integra fuentes sin permiso.** Todas las integradas dieron permiso por
  escrito. Ese permiso cubre el sitio de cada una, no las traducciones de
  terceros que republiquen.
- **No expone contenido +18 ni panel admin en la edición de Google Play.** Se
  filtra en el servidor por identificador de canal (`MangaTotalChannel/play`)
  y el anime en esa variante exige verificación explícita y aceptación de
  términos.

Esto no es un detalle legal decorativo: es lo que hace que la app se pueda
publicar en Play Store y evita consumir CPU/egreso de Vercel o R2 con medios
de terceros.

## 1.5 Los tres lugares donde corre

| Dónde | Qué es | Cómo se actualiza |
|---|---|---|
| **Web** | Next.js en Vercel | Cada push a `main` |
| **Windows** | Tauri: una ventana que carga la web, más un puente nativo | Instalador nuevo, avisado desde la app |
| **Android** | Capacitor: un WebView que carga la web, más un puente nativo | APK nuevo, avisado desde la app |

Lo importante: **las dos apps cargan la misma web de Vercel**. Un cambio de
interfaz o de una fuente llega a todo el mundo con un push, sin recompilar
nada. Solo hay que recompilar cuando cambia el **código nativo** (el puente
de las fuentes, el actualizador, los permisos).

Ver [`10-apps-y-publicacion.md`](10-apps-y-publicacion.md).
