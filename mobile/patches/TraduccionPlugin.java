package app.mangatotal.android;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.common.model.DownloadConditions;
import com.google.mlkit.nl.translate.TranslateLanguage;
import com.google.mlkit.nl.translate.Translation;
import com.google.mlkit.nl.translate.Translator;
import com.google.mlkit.nl.translate.TranslatorOptions;
import com.google.mlkit.nl.languageid.LanguageIdentification;
import com.google.mlkit.nl.languageid.LanguageIdentifier;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

// Un recorte a la vez. Nunca recibe URLs ni descarga páginas. Los únicos
// recursos que instala el SDK son los modelos de reconocimiento y traducción.
@CapacitorPlugin(name = "Traduccion")
public class TraduccionPlugin extends Plugin {
    private final ExecutorService cola = Executors.newSingleThreadExecutor();
    private final AtomicBoolean ocupado = new AtomicBoolean();
    private TextRecognizer detector;
    private Translator traductor;
    private Translator ingles;
    private LanguageIdentifier idiomas;
    private String origen;
    private boolean puente;

    // El color dominante en el borde de cada línea permite limpiar solo
    // esa línea. Si hay dibujo o trama compleja, evitar pintar un parche.
    private String fondo(Bitmap foto, Dialogo l, int ancho, int alto) {
        int a = foto.getWidth(), h = foto.getHeight();
        int x0 = Math.max(0, Math.min(a-1, (l.x-1)*a/ancho));
        int x1 = Math.max(0, Math.min(a-1, (l.x+l.w+1)*a/ancho));
        int y0 = Math.max(0, Math.min(h-1, (l.y-1)*h/alto));
        int y1 = Math.max(0, Math.min(h-1, (l.y+l.h+1)*h/alto));
        int[] colores = new int[48];
        for (int i=0; i<12; i++) {
            int x = x0+(x1-x0)*i/11, y = y0+(y1-y0)*i/11;
            colores[4*i] = foto.getPixel(x, y0);
            colores[4*i+1] = foto.getPixel(x, y1);
            colores[4*i+2] = foto.getPixel(x0, y);
            colores[4*i+3] = foto.getPixel(x1, y);
        }
        java.util.Arrays.sort(colores);
        int c = colores[24], iguales = 0, claros = 0;
        for (int color : colores) {
            if ((color & 255) >= 226 && ((color >> 8) & 255) >= 226 && ((color >> 16) & 255) >= 226) claros++;
            int diferencia = 0;
            for (int k=0; k<24; k+=8) diferencia += Math.abs(((color>>k)&255)-((c>>k)&255));
            if (diferencia < 65) iguales++;
        }
        if (iguales >= 26) return String.format(Locale.ROOT, "#%06x", c & 0xffffff);
        // En letra pequeña el borde suele tocar tinta. Confirmar que el
        // interior sea papel claro antes de cubrir los restos de la línea.
        if (claros >= 18) {
            int blancos = 0;
            for (int j=1; j<=6; j++) for (int i=1; i<=10; i++) {
                int pixel = foto.getPixel(x0+(x1-x0)*i/11, y0+(y1-y0)*j/7);
                if (Math.min(pixel & 255, Math.min((pixel>>8)&255, (pixel>>16)&255)) >= 225) blancos++;
            }
            if (blancos >= 37) return "#ffffff";
        }
        return "";
    }

    // Hasta tres recortes de letras pequeñas en una única petición local.
    // No ampliar la tira entera ni repetir el OCR si la letra ya es grande.
    private void recuperar(Bitmap foto, List<Dialogo> partes, int ancho, int alto) throws Exception {
        int w = foto.getWidth(), h = foto.getHeight();
        float sx = (float) w / ancho, sy = (float) h / alto;
        List<Rect> zonas = new ArrayList<>();
        for (Dialogo d : partes) {
            if (d.h * sy > 17 || d.h * sy < 5 || d.w * sx > 186 || d.texto.length() < 2) continue;
            int x = Math.round((d.x + d.w / 2f) * sx), y = Math.round((d.y + d.h / 2f) * sy);
            boolean cubierta = false;
            for (Rect z : zonas) if (z.contains(x,y)) cubierta = true;
            if (cubierta) continue;
            int izq = Math.max(0, Math.min(w-224, x-112)), arriba = Math.max(0, Math.min(h-208, y-76));
            zonas.add(new Rect(izq, arriba, Math.min(w, izq+224), Math.min(h, arriba+208)));
            if (zonas.size() == 3) break;
        }
        // Cuando el OCR no encontró ni una línea, buscar varios renglones
        // de tinta fina sobre papel claro sin ampliar toda la página.
        if (partes.isEmpty()) {
            int[] fila = new int[w];
            int[] marcas = new int[(w+63)/64];
            for (int y=0; y<h && zonas.size()<3; y+=4) {
                foto.getPixels(fila,0,w,0,y,w,1);
                for (int x=0; x+64<=w && zonas.size()<3; x+=64) {
                    int claros=0, trazos=0;
                    boolean tinta=false;
                    for (int j=x; j<x+64; j++) {
                        int luz = (fila[j]>>8)&255;
                        if (luz>220) claros++;
                        if (luz<120 && !tinta) trazos++;
                        tinta = luz<120;
                    }
                    int k = x/64;
                    if (claros>=37 && trazos>=5) marcas[k]++;
                    else marcas[k] = Math.max(0, marcas[k]-1);
                    if (marcas[k]<4) continue;
                    marcas[k]=0;
                    boolean cubierta = false;
                    for (Rect z : zonas) if (z.contains(x+32,y)) cubierta = true;
                    if (cubierta) continue;
                    int izq=Math.max(0,Math.min(w-224,x-80)), arriba=Math.max(0,Math.min(h-208,y-72));
                    zonas.add(new Rect(izq,arriba,Math.min(w,izq+224),Math.min(h,arriba+208)));
                }
            }
        }
        if (zonas.isEmpty()) return;
        Bitmap muestra = Bitmap.createBitmap(480, 448*zonas.size(), Bitmap.Config.ARGB_8888);
        try {
            Canvas lienzo = new Canvas(muestra);
            lienzo.drawColor(0xffffffff);
            Paint pincel = new Paint(Paint.FILTER_BITMAP_FLAG);
            for (int i=0; i<zonas.size(); i++) {
                Rect z = zonas.get(i);
                int y = i*448+16;
                lienzo.drawBitmap(foto, z, new Rect(16,y,16+2*z.width(),y+2*z.height()), pincel);
            }
            Text texto = Tasks.await(detector.process(InputImage.fromBitmap(muestra,0)), 30, TimeUnit.SECONDS);
            for (Text.TextBlock bloque : texto.getTextBlocks()) for (Text.Line linea : bloque.getLines()) {
                Rect r = linea.getBoundingBox();
                String s = linea.getText().trim();
                if (r == null || r.isEmpty() || s.codePoints().noneMatch(Character::isLetter)) continue;
                int i = r.centerY()/448;
                if (i < 0 || i >= zonas.size()) continue;
                Rect z = zonas.get(i);
                int a = r.left-16, b = r.top-16-448*i;
                // Ignorar palabras recortadas por los bordes artificiales.
                if (a < 2 || b < 2 || a+r.width() > 2*z.width()-2 || b+r.height() > 2*z.height()-2) continue;
                Dialogo d = new Dialogo(Math.round((z.left+a/2f)/sx), Math.round((z.top+b/2f)/sy),
                    Math.round(r.width()/(2*sx)), Math.round(r.height()/(2*sy)), s);
                if (d.w > 0 && d.h > 0 && Dialogo.nuevaLinea(partes, d)) partes.add(d);
            }
        } finally { muestra.recycle(); }
    }

    @PluginMethod
    public void modelo(PluginCall call) {
        cola.execute(() -> {
            try {
                JSObject datos = new JSObject();
                datos.put("directorio", ModeloLocal.preparar(getContext()));
                call.resolve(datos);
            } catch (Exception e) {
                call.reject("Bergamot no disponible. Comprobá el Wi-Fi y el espacio libre.");
            }
        });
    }

    private void cerrar() {
        if (detector != null) detector.close();
        if (traductor != null) traductor.close();
        if (ingles != null) ingles.close();
        if (idiomas != null) idiomas.close();
        ingles = null;
        idiomas = null;
        detector = null;
        traductor = null;
        origen = null;
    }

    private void preparar(String idioma, boolean intermedio) throws Exception {
        if (idioma.equals(origen) && puente == intermedio) return;
        cerrar();
        puente = intermedio;
        switch (idioma) {
            case "ja": detector = TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build()); break;
            case "ko": detector = TextRecognition.getClient(new KoreanTextRecognizerOptions.Builder().build()); break;
            case "zh": detector = TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build()); break;
            case "en": detector = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS); break;
            default: throw new IllegalArgumentException();
        }
        if (puente && "en".equals(idioma)) {
            origen = idioma;
            return;
        }
        traductor = Translation.getClient(new TranslatorOptions.Builder()
            .setSourceLanguage(idioma).setTargetLanguage(puente ? TranslateLanguage.ENGLISH : TranslateLanguage.SPANISH).build());
        Tasks.await(traductor.downloadModelIfNeeded(new DownloadConditions.Builder().requireWifi().build()), 120, TimeUnit.SECONDS);
        origen = idioma;
        idiomas = LanguageIdentification.getClient();
    }

    private boolean esIngles(String texto) throws Exception {
        return texto.length() >= 5 && !Dialogo.oriental(texto) &&
            "en".equals(Tasks.await(idiomas.identifyLanguage(texto), 3, TimeUnit.SECONDS));
    }

    private Translator desdeIngles() throws Exception {
        if ("en".equals(origen)) return traductor;
        if (ingles == null) {
            Translator otro = Translation.getClient(new TranslatorOptions.Builder()
                .setSourceLanguage(TranslateLanguage.ENGLISH).setTargetLanguage(TranslateLanguage.SPANISH).build());
            try {
                Tasks.await(otro.downloadModelIfNeeded(new DownloadConditions.Builder().requireWifi().build()), 15, TimeUnit.SECONDS);
                ingles = otro;
            } catch (Exception e) {
                otro.close();
                throw e;
            }
        }
        return ingles;
    }

    private String traducir(String original) throws Exception {
        if (puente) {
            if ("en".equals(origen) || esIngles(original)) return original;
            return Tasks.await(traductor.translate(original), 15, TimeUnit.SECONDS).trim();
        }
        Translator elegido = traductor;
        if (!"en".equals(origen) && !Dialogo.oriental(original)) {
            try { if (esIngles(original)) elegido = desdeIngles(); }
            catch (Exception ignorado) { /* Conservar el modelo disponible sin conexión. */ }
        }
        String resultado = Tasks.await(elegido.translate(original), 15, TimeUnit.SECONDS).trim();
        if (resultado.isEmpty()) resultado = original;
        // Revisar cada frase por separado para no volver a traducir las partes
        // que ya están en español. Los nombres propios pueden quedar intactos.
        String[] frases = resultado.split("(?<=[.!?;:,])\\s+");
        for (int i = 0; i < frases.length; i++) {
            String frase = frases[i];
            try {
                boolean intacta = elegido == traductor && "en".equals(origen) && frase.equalsIgnoreCase(original);
                if (!intacta && !esIngles(frase)) continue;
                String intento = frase.toLowerCase(Locale.ENGLISH);
                if (intacta && intento.matches(".*[a-z]$")) intento += ".";
                String nueva = Tasks.await(desdeIngles().translate(intento), 10, TimeUnit.SECONDS).trim();
                if (!nueva.isEmpty() && !esIngles(nueva)) frases[i] = nueva;
            } catch (Exception ignorado) { /* Una revisión opcional no debe descartar la primera traducción. */ }
        }
        return android.text.TextUtils.join(" ", frases);
    }

    @PluginMethod
    public void procesar(PluginCall call) {
        String datos = call.getString("imagen", "");
        String idioma = call.getString("idioma", "");
        if (datos.isEmpty() || datos.length() > 4000000 || !ocupado.compareAndSet(false, true)) {
            call.reject("Recorte inválido o motor ocupado");
            return;
        }
        cola.execute(() -> {
            Bitmap bitmap = null;
            try {
                byte[] bytes = Base64.decode(datos, Base64.DEFAULT);
                BitmapFactory.Options opciones = new BitmapFactory.Options();
                opciones.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opciones);
                if (opciones.outWidth < 1 || opciones.outHeight < 1 ||
                    opciones.outWidth > 1280 || opciones.outHeight > 2048) throw new IllegalArgumentException();
                preparar(idioma, call.getBoolean("intermedio", false));
                bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                // Ampliar páginas de baja resolución solo para el OCR. El lector
                // sigue usando el original y las coordenadas vuelven a su escala.
                int ancho = bitmap.getWidth(), alto = bitmap.getHeight();
                float escala = Math.min(2f, Math.min(1200f / ancho, 2048f / alto));
                if (escala > 1.15f) {
                    Bitmap ampliada = Bitmap.createScaledBitmap(bitmap, Math.round(ancho * escala), Math.round(alto * escala), true);
                    bitmap.recycle();
                    bitmap = ampliada;
                }
                Text texto = Tasks.await(detector.process(InputImage.fromBitmap(bitmap, 0)), 30, TimeUnit.SECONDS);
                JSArray bloques = new JSArray();
                List<Dialogo> partes = new ArrayList<>();
                int indiceBloque = 0;
                for (Text.TextBlock bloque : texto.getTextBlocks()) {
                    indiceBloque++;
                    // Un bloque puede abarcar varios globos. Conservar la geometría
                    // de cada renglón, incluso cuando forman una sola frase.
                    for (Text.Line linea : bloque.getLines()) {
                        Rect r = linea.getBoundingBox();
                        String original = linea.getText().trim();
                        if (r == null || r.isEmpty() || original.codePoints().noneMatch(Character::isLetterOrDigit)) continue;
                        float sx = (float) ancho / bitmap.getWidth(), sy = (float) alto / bitmap.getHeight();
                        partes.add(new Dialogo(Math.round(r.left*sx), Math.round(r.top*sy),
                            Math.round(r.width()*sx), Math.round(r.height()*sy), original, indiceBloque));
                    }
                }
                boolean parcial = false;
                try { recuperar(bitmap, partes, ancho, alto); }
                catch (Exception falloAmpliacion) { parcial = true; }
                for (Dialogo d : Dialogo.agrupar(partes, idioma)) {
                    try {
                        String resultado = traducir(d.texto);
                        if (resultado.isEmpty() || (!puente && resultado.equalsIgnoreCase(d.texto))) continue;
                        JSObject b = new JSObject();
                        JSArray lineas = new JSArray();
                        for (Dialogo l : d.lineas) {
                            JSArray zona = new JSArray();
                            zona.put(l.x); zona.put(l.y); zona.put(l.w); zona.put(l.h);
                            zona.put(fondo(bitmap, l, ancho, alto));
                            lineas.put(zona);
                        }
                        b.put("lineas", lineas);
                        // El SVG recorta al límite del grupo. Dejar sitio para
                        // borrar también el contorno de la tinta de los extremos.
                        int margen = Math.min(3, Math.max(1, d.h / d.lineas.size() / 8));
                        int x = Math.max(0, d.x-margen), y = Math.max(0, d.y-margen);
                        b.put("x", x);
                        b.put("y", y);
                        b.put("w", Math.min(ancho, d.x+d.w+margen)-x);
                        b.put("h", Math.min(alto, d.y+d.h+margen)-y);
                        b.put("texto", resultado);
                        bloques.put(b);
                    } catch (Exception falloBloque) {
                        parcial = true;
                    }
                }
                JSObject salida = new JSObject();
                salida.put("parcial", parcial);
                salida.put("bloques", bloques);
                call.resolve(salida);
            } catch (Exception fallo) {
                cerrar();
                call.reject("No se pudo traducir. Revisá el Wi-Fi y los Servicios de Google Play.");
            } finally {
                if (bitmap != null) bitmap.recycle();
                ocupado.set(false);
            }
        });
    }

    @PluginMethod
    public void liberar(PluginCall call) {
        cola.execute(this::cerrar);
        call.resolve();
    }

    @Override protected void handleOnDestroy() {
        cola.execute(this::cerrar);
        cola.shutdown();
    }
}
