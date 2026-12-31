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

## Motor de traducción desde la versión 1.9.26

El APK incluye [Bergamot 0.4.9](https://github.com/browsermt/bergamot-translator)
con licencia [MPL-2.0](https://www.mozilla.org/MPL/2.0/). Los archivos del
motor proceden del paquete @browsermt/bergamot-translator fijado en el lockfile.
El adaptador en src/components/reader/bergamot.ts le entrega las dependencias
locales desde Capacitor. Si se actualiza el paquete hay que verificar y renovar
las huellas y cambiar la carpeta de versión en ModeloLocal.java.

Con la traducción activa y Bergamot seleccionado, ModeloLocal descarga por Wi-Fi
los tres archivos del par en-es del registro de Bergamot (21 MB en total).
Se guardan en el directorio privado sin respaldo y se validan antes de usarlos.
Para japonés, chino y coreano, ML Kit genera el texto intermedio en inglés.
Si no se puede usar Bergamot, el lector vuelve al traductor anterior.
El marcador de caché distingue ambos motores. El OCR entrega las coordenadas
de cada línea y una muestra del color del fondo. Las zonas de color irregular
se dejan sin cubrir para preservar el dibujo.

Para probar el motor real en Edge, configurar BERGAMOT_DIR con una carpeta que
contenga vocab.bin, lex.bin y model.bin verificados con las huellas que figuran
en ModeloLocal.java. La prueba sigue simulando la detección de texto de Android.

## Diálogos desde el APK 1.9.29

El OCR conserva la referencia al bloque y las líneas numéricas dentro del
diálogo. En inglés se reparan apóstrofos y cortes sin guion solo para palabras
conocidas. La caché del APK local usa dialogos-v4 para recalcular al leer.

El lector aplica glosarioManga.ts al inglés original o intermedio antes de
Bergamot. Las coincidencias completas se resuelven en el dispositivo. Las
demás frases pasan por el modelo y se revisan según el texto de origen.
El modo básico de ML Kit solo comparte las mejoras del OCR. Para comprobar
el orden y las sustituciones, ejecutar desde la raíz
`node --test scripts/verificar-glosario.cjs`.

## Letras pequeñas desde el APK 1.9.30

Cuando ML Kit reconoce letras diminutas, se amplían hasta tres zonas en una
sola imagen temporal de 480 × 1344 como máximo. Si no detectó ninguna línea,
se buscan trazos sobre fondo claro. Solo se incorporan líneas nuevas.
El segundo intento es opcional y puede sumar tiempo en la primera lectura.
La caché dialogos-v5 separa los resultados del APK anterior. Al repetir una
franja ya traducida, el lector consulta la caché antes de iniciar Bergamot.
