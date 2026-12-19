package app.mangatotal.android;

import android.app.ActivityManager;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import java.io.*;
import java.net.URL;
import java.security.MessageDigest;
import javax.net.ssl.HttpsURLConnection;

// Los binarios ejecutables vienen del APK firmado. Solo se descargan pesos y
// vocabularios del registro de Bergamot, verificados antes de su primer uso.
final class ModeloLocal {
    private static final String BASE = "https://bergamot.s3.amazonaws.com/models/enes/";
    private static final String[][] DATOS = {
        {"vocab.bin", "vocab.esen.spm", "909b1eea1face0d7f90a474fe29a8c0fef8d104b6e41e65616f864c964ba8845"},
        {"lex.bin", "lex.50.50.enes.s2t.bin", "3a113d713dec3cf1d12bba5b138ae616e28bba4bbc7fe7fd39ba145e26b86d7f"},
        {"model.bin", "model.enes.intgemm.alphas.bin", "fa7460037a3163e03fe1d23602f964bff2331da6ee813637e092ddf37156ef53"}
    };

    static String preparar(Context context) throws Exception {
        ActivityManager am = context.getSystemService(ActivityManager.class);
        if (am == null || am.isLowRamDevice()) throw new IOException("Memoria reducida");
        File dir = new File(context.getNoBackupFilesDir(), "bergamot-049-v1");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException();
        for (String nombre : new String[]{"translator-worker.js","bergamot-translator-worker.js","bergamot-translator-worker.wasm"}) {
            File archivo = new File(dir, nombre);
            if (!archivo.isFile()) copiar(context.getAssets().open("bergamot/" + nombre), archivo, null);
        }
        for (String[] dato : DATOS) {
            File archivo = new File(dir, dato[0]);
            if (archivo.isFile()) continue;
            ConnectivityManager cm = context.getSystemService(ConnectivityManager.class);
            NetworkCapabilities red = cm.getNetworkCapabilities(cm.getActiveNetwork());
            if (red == null || !red.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) throw new IOException("Se necesita Wi-Fi");
            HttpsURLConnection c = (HttpsURLConnection) new URL(BASE + dato[1]).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(8000);
            c.setReadTimeout(20000);
            try {
                if (c.getResponseCode() != 200) throw new IOException();
                copiar(c.getInputStream(), archivo, dato[2]);
            } finally { c.disconnect(); }
        }
        return dir.getAbsolutePath();
    }

    private static void copiar(InputStream entrada, File destino, String esperado) throws Exception {
        File temp = new File(destino.getPath() + ".part");
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        try {
            try (InputStream in = entrada; FileOutputStream out = new FileOutputStream(temp)) {
                byte[] buffer = new byte[32768];
                int total = 0;
                for (int n; (n = in.read(buffer)) != -1;) {
                    total += n;
                    if (total > 20000000) throw new IOException();
                    sha.update(buffer, 0, n);
                    out.write(buffer, 0, n);
                }
            }
            if (esperado != null) {
                StringBuilder hash = new StringBuilder();
                for (byte b : sha.digest()) hash.append(String.format("%02x", b & 255));
                if (!esperado.equals(hash.toString())) throw new IOException("Modelo dañado");
            }
            if (!temp.renameTo(destino)) throw new IOException();
        } finally { if (temp.exists()) temp.delete(); }
    }
}
