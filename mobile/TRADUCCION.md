# Traductor local para Android

En mobile, con el JDK y el SDK indicados en README.md, ejecutar
`npm run publicar:apk`. Se comprueban versión, paquete y firma antes de copiar
el APK a public/descargas. El traductor forma parte de las compilaciones
Android y está desactivado hasta que el lector elija el idioma de origen.

Todas las cuentas pueden usar el traductor en Android. El APK por sí mismo no
otorga acceso a las fuentes privadas. En el engranaje del lector, seleccionar
el idioma de origen. El destino es español. La primera vez se necesitan los
Servicios de Google Play y Wi-Fi para instalar modelos. Tocar el texto
traducido revela el original unos segundos.

El lector prepara franjas cercanas a la pantalla. El puente usa ML Kit
en el teléfono. La caché de textos se separa por usuario, idioma y hash
del recorte. Borrar traducciones no elimina modelos. El CDN de una fuente
puede recibir una nueva solicitud directa si el navegador no puede usar
la imagen externa en Canvas. No se usa el proxy para traducir.

Desde 1.9.25, Dialogo agrupa líneas antes de traducir. Un modelo de
identificación de idioma revisa las frases que quedaron en inglés. No
se envía el texto a un servidor. La caché usa una clave distinta desde el
código 38 para evitar reutilizar traducciones de la versión anterior.
Para comprobar la agrupación desde la raíz con JDK 21:

```sh
javac -encoding UTF-8 -d mobile/android/build/prueba-dialogo mobile/patches/Dialogo.java mobile/scripts/PruebaDialogo.java
java -cp mobile/android/build/prueba-dialogo app.mangatotal.android.PruebaDialogo
```

Después de next build, scripts/qa-fuente-privada.cjs simula el motor en
Edge para verificar el lector y la caché. Probar en Android real la descarga
inicial, la lectura sin conexión con modelos instalados y el rendimiento
en tiras largas. La detección de globos y el ajuste del texto son aproximados.
