# MangaTotal para escritorio (Windows)

App nativa que muestra MangaTotal en su propia ventana, con ícono en el
escritorio y sin barra del navegador. Pesa unos pocos MB porque usa el
WebView2 que ya trae Windows, no un navegador embebido.

La app carga `https://www.mangatotal.com`, así que **siempre está
actualizada**: cada deploy de la web se ve en el acto, sin reinstalar nada.

## Qué hay que instalar una sola vez

1. **Rust** — https://rustup.rs → descargar `rustup-init.exe` y ejecutarlo
   (opción 1, la predeterminada).
2. **Herramientas de compilación de Microsoft C++** — el propio instalador de
   Rust avisa si faltan. Se bajan desde
   https://visualstudio.microsoft.com/visual-cpp-build-tools/ marcando
   "Desarrollo para el escritorio con C++".

WebView2 ya viene incluido en Windows 11.

Para verificar que quedó todo:

```powershell
rustc --version
cargo --version
```

## Generar el instalador

```powershell
cd "D:\Pagina Web mangastotal\desktop"
npm install
npm run build
```

La primera compilación tarda varios minutos (Rust compila sus dependencias);
las siguientes son mucho más rápidas.

El instalador queda en:

```
desktop\src-tauri\target\release\bundle\nsis\MangaTotal_1.17.0_x64-setup.exe
```

Ese `.exe` es el que se instala y se puede compartir (para publicarlo en la web se
copia a `public\descargas\MangaTotal-windows-setup.exe` y se actualiza
`public\descargas\windows-version.json`).

## Probar sin generar instalador

```powershell
npm run dev
```

Abre la app directamente para ver cómo queda.

## Notas

- La app necesita internet: los catálogos, cuentas y sincronización viven en
  línea (los invitados también conservan avance local en WebView2 y pueden
  descargar capítulos en carpetas locales). Sin conexión aparece la pantalla
  "Sin conexión".
- El puente nativo (`src-tauri/src/main.rs`) expone `traer_imagen`,
  `traer_pagina`, `enviar_json`, `resolver_desafio`, `limpiar_verificacion`,
  `descargar_actualizacion` e `instalar_actualizacion`.
- Para cambiar la versión, editar `version` en `src-tauri/tauri.conf.json`
  (actualmente `1.17.0`) y reflejar el nuevo `versionCode` en
  `public/descargas/windows-version.json`.
- Windows Defender suele marcar el instalador sin firma como falso positivo:
  ver `../WINDOWS-DICE-QUE-ES-UN-VIRUS.txt`.
- Si algún día se usa otro dominio, actualizar `build.frontendDist` en
  `src-tauri/tauri.conf.json`.
