# Traductor local para Android

En mobile, con el JDK y el SDK indicados en README.md, ejecutar
`npm run build:traductor`. Se verifica la firma histórica del APK y el resultado
queda en `mobile/android/MangaTotal-Traductor.apk` fuera del repositorio.
Para dejar la variante pública configurada de nuevo, ejecutar `npm run patch:local`.
El APK de Google Play y el APK público no empaquetan el plugin. La versión
especial se mantiene en version.json. Al actualizar el APK público hay que
recompilar también la edición especial con un código igual o superior.

Los layouts de lectura habilitan los ajustes únicamente a Nycks con correo
verificado y rol de administrador en el canal local. El APK por sí mismo no
otorga acceso a las fuentes privadas. En el engranaje del lector, seleccionar
el idioma de origen. El destino es español. La primera vez se necesitan los
Servicios de Google Play y Wi-Fi para instalar modelos. Tocar el texto
traducido revela el original unos segundos.

El lector prepara franjas cercanas a la pantalla. El puente usa ML Kit
en el teléfono. La caché de textos se separa por usuario, idioma y hash
del recorte. Borrar traducciones no elimina modelos. El CDN de una fuente
puede recibir una nueva solicitud directa si el navegador no puede usar
la imagen externa en Canvas. No se usa el proxy para traducir.

Después de next build, scripts/qa-fuente-privada.cjs simula el motor en
Edge para verificar el lector y la caché. Probar en Android real la descarga
inicial, la lectura sin conexión con modelos instalados y el rendimiento
en tiras largas. La detección de globos y el ajuste del texto son aproximados.
