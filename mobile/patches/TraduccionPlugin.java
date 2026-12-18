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
    private String origen;

    private void cerrar() {
        if (detector != null) detector.close();
        if (traductor != null) traductor.close();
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
                Text texto = Tasks.await(detector.process(InputImage.fromBitmap(bitmap, 0)), 30, TimeUnit.SECONDS);
                JSArray bloques = new JSArray();
                for (Text.TextBlock bloque : texto.getTextBlocks()) {
                    Rect r = bloque.getBoundingBox();
                    String original = bloque.getText().replace('\n', ' ').trim();
                    if (r == null || r.isEmpty() || original.isEmpty() || original.length() > 1500 ||
                        original.codePoints().noneMatch(Character::isLetter)) continue;
                    String resultado = Tasks.await(traductor.translate(original), 15, TimeUnit.SECONDS);
                    if (!resultado.equalsIgnoreCase(original)) {
                        JSObject b = new JSObject();
                        b.put("x", r.left);
                        b.put("y", r.top);
                        b.put("w", r.width());
                        b.put("h", r.height());
                        b.put("texto", resultado);
                        bloques.put(b);
                    }
                    if (bloques.length() >= 60) break;
                }
                JSObject salida = new JSObject();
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
