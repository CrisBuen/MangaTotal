package app.mangatotal.android;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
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

    private void preparar(String idioma) throws Exception {
        if (idioma.equals(origen)) return;
        cerrar();
        switch (idioma) {
            case "ja": detector = TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build()); break;
            case "ko": detector = TextRecognition.getClient(new KoreanTextRecognizerOptions.Builder().build()); break;
            case "zh": detector = TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build()); break;
            case "en": detector = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS); break;
            default: throw new IllegalArgumentException();
        }
        traductor = Translation.getClient(new TranslatorOptions.Builder()
            .setSourceLanguage(idioma).setTargetLanguage(TranslateLanguage.SPANISH).build());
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
                preparar(idioma);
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
                for (Text.TextBlock bloque : texto.getTextBlocks()) {
                    Rect r = bloque.getBoundingBox();
                    String original = bloque.getText().trim();
                    if (r == null || r.isEmpty() || original.codePoints().noneMatch(Character::isLetter)) continue;
                    float sx = (float) ancho / bitmap.getWidth(), sy = (float) alto / bitmap.getHeight();
                    partes.add(new Dialogo(Math.round(r.left*sx), Math.round(r.top*sy),
                        Math.round(r.width()*sx), Math.round(r.height()*sy), original));
                }
                boolean parcial = false;
                for (Dialogo d : Dialogo.agrupar(partes, idioma)) {
                    try {
                        String resultado = traducir(d.texto);
                        if (resultado.equalsIgnoreCase(d.texto)) continue;
                        JSObject b = new JSObject();
                        b.put("x", d.x);
                        b.put("y", d.y);
                        b.put("w", d.w);
                        b.put("h", d.h);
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
