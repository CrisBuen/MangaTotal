# 2. Arquitectura

## 2.1 Stack

| Capa | Qué se usa | Por qué |
|---|---|---|
| Web (UI + API) | **Next.js 15**, App Router, TypeScript | Un solo proyecto sirve la interfaz y la API |
| Estilos | **Tailwind CSS** | Todo el diseño vive en las clases; no hay hojas de estilo sueltas |
| Base de datos | **Postgres en Neon**, vía **Prisma 6** | Vercel no tiene disco persistente: SQLite no sirve |
| Sesión | Cookie firmada (`iron-session` + `SESSION_SECRET`) + `bcrypt` | Login por apodo y contraseña, con verificación de correo y recuperación vía Resend |
| Imágenes propias | **Cloudflare R2** (o Vercel Blob / disco local) | Ver `STORAGE_PROVIDER` en [`09`](09-despliegue-vercel.md) |
| Miniaturas y análisis de imagen | **sharp** | Portadas y medidas de página al ingerir `.zip` |
| Reproductor de anime | **hls.js** + iframe embebido | `src/components/anime/JkanimePlayer.tsx` |
| App Windows | **Tauri v2** (Rust) | `desktop/` |
| App Android | **Capacitor 8** | `mobile/` |

## 2.2 Estructura

```
src/
  app/
    (reader)/          páginas con la navegación de la experiencia activa
      lectura/         inicio de Lectura + descubrimiento por fuentes y géneros
      biblioteca/      catálogo propio + guardadas + anime + historial + AniList
      explorar/        catálogos de lectura externa y sección animada (JKAnime, TioAnime, MundoDonghua, HentaiTV)
      externo/         fichas de series externas, una carpeta por fuente
      serie/           ficha de una serie propia
      anime/           AniList + rutas heredadas de anime animado y /anime/mi-lista
      aleatorio/       la ruleta
      noticias/        anuncios propios + feed de Somos Kudasai
      migrar/          migración de series y progreso entre fuentes
      fuentes/         listado de fuentes de lectura integradas
      mas/             accesos secundarios (ajustes, perfil, consulta, estadísticas, info)
      perfil/          cuenta, avatar, correo verificado, contraseña y descargas de apps
      ajustes/         preferencias de fuentes, +18, contenido animado e importador Mihon
      consulta/        formulario de soporte y reporte de errores
      estadisticas/    métricas personales de lectura
    (admin)/           subir capítulos, series, usuarios, noticias y analíticas
    leer/              lector de capítulos PROPIOS
    leer-externo/      lector de capítulos EXTERNOS, uno por fuente
    api/               todas las rutas de servidor
  components/
    reader/            el lector: cascada, RTL, progreso, botón flotante, descarga, volver
    anime/             reproductor HLS/embed, catálogos animados y rastreador
    discover/          carrusel y rieles de descubrimiento (OpenDesign)
    experience/        entrada dual Lectura/Anime y navegación contextual
    home/              inicio de Lectura, continuar leyendo y top semanal
    library/           tarjetas, guardado, historial, progreso, migración e importación Mihon
    fuentes/           ImagenFuente (puente nativo cero-flash), portadas y avisos
    analytics/         medición anónima de lecturas y presencia
    dashboard/         gráficos y exportación Power BI para admin
    layout/            NavigationTracker (pila y scroll estilo Mihon)
    pwa/               instalación, comprobador y avisos de actualización (APK/EXE)
    ui/                piezas sueltas reutilizables
  lib/                 la lógica: una fuente = un archivo
prisma/                esquema y migraciones
desktop/               app de Windows (Tauri)
mobile/                app de Android (Capacitor)
docs/                  esto
```

## 2.3 La regla que ordena todo: una fuente, un archivo

Cada fuente externa vive en `src/lib/<fuente>.ts` y expone siempre lo mismo:
catálogo, ficha y páginas de un capítulo. Las páginas de `src/app` solo
llaman a esas funciones.

Cuando una fuente cambia su sitio, **se toca un archivo y nada más**. Esa es
la razón de que estén separadas aunque se parezcan.

> **No unificar las páginas de las fuentes.** Se parecen entre sí pero están
> escritas distinto a pedido del dueño. Extraer "un componente común para
> quitar duplicación" va contra una decisión tomada. Está también en
> [`AGENTS.md`](../AGENTS.md).

## 2.4 Los tres caminos para leer una fuente externa

Este es el concepto central del proyecto y conviene entenderlo antes de tocar
nada de `src/lib/`.

Algunos sitios bloquean a los servidores (aceptan a una persona en su casa,
pero no a una IP de centro de datos). Otros piden a Cloudflare que compruebe
que hay una persona. Por eso hay tres caminos, y cada fuente usa el que le
sirve:

```
1. Servidor          navegador → nuestra API → sitio de la fuente
   (lo normal)       Funciona en web, Windows y Android por igual.

2. Puente nativo     navegador → puente de la app → sitio de la fuente
   (si bloquean)     Sale desde la conexión de la persona.
                     Solo Windows y Android. En la web no hay forma.

3. Verificación      se abre una ventana con la casilla de Cloudflare,
   (si la piden)     la resuelve una persona, y el permiso queda guardado
                     para los pedidos siguientes. Solo Windows y Android.
```

Las piezas:

| Archivo | Qué hace |
|---|---|
| `src/lib/fuenteNativa.ts` | Elige el camino de HTML/JSON. Es el único lugar que sabe si hay puente |
| `src/lib/imagenFuenteNativa.ts` | Cola nativa de hasta 6 descargas simultáneas y caché RAM (36 MiB / 64 entradas) |
| `src/lib/navegacionEstado.ts` | Pila de navegación, restauración exacta de scroll en `/explorar` y posiciones sub-página |
| `src/components/fuentes/ImagenFuente.tsx` | Carga imágenes directo del CDN en apps sin pasar por Vercel y evitando revocar `blob:` al scrollear |
| `desktop/src-tauri/src/main.rs` | Puente de Windows (`traer_imagen`, `traer_pagina`, `enviar_json`, desafíos y actualización) |
| `mobile/patches/FuentesPlugin.java` | Puente de Android (`traerImagen`, `traerPagina`, `enviarJson`, descargas, desafíos y actualización) |
| `mobile/patches/DesafioActivity.java` | La ventana de la casilla de Cloudflare |
| `src/components/fuentes/AvisoFuente.tsx` | Lo que ve la persona cuando falta verificar |

Los dos puentes tienen **la misma forma a propósito** (mismos nombres de
comandos, mismos avisos), así que la web no distingue una plataforma de la
otra. Si tocás uno, tocá el otro.

Los dos tienen además una **lista de dominios permitidos**. No son
navegadores de uso libre: solo dejan pedir a los sitios de las fuentes
integradas. Al agregar una fuente hay que sumar su dominio **en los dos**.

## 2.5 Decisiones que parecen raras y tienen motivo

**Postgres y no SQLite.** Vercel no guarda archivos entre peticiones. Un
`.db` en disco se pierde. Ver [`09`](09-despliegue-vercel.md).

**Una sola conexión por instancia** (`src/lib/db.ts`). Vercel levanta muchas
instancias y cada una abriría su propio grupo de conexiones. Sin esto,
Postgres se queda sin conexiones justo cuando hay tráfico, con errores
intermitentes. Ese mismo archivo detecta el endpoint agrupado de Neon y le
avisa a Prisma que hay un PgBouncer delante.

**Las imágenes externas se cargan desde el sitio de origen**, nunca se
copian. Es lo que dice el permiso de cada fuente.

**Los comentarios están en español y explican el porqué.** Son el registro de
cosas que costaron mucho averiguar. No borrarlos ni traducirlos.
