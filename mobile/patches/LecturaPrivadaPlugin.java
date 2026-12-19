package app.mangatotal.android;

import android.app.Dialog;
import android.os.Handler;
import android.os.Looper;
import android.webkit.*;
import android.widget.*;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.URL;
import java.util.Scanner;
import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name = "LecturaPrivada")
public class LecturaPrivadaPlugin extends Plugin {
    private static final String APP = "https://www.mangatotal.com";
    private static final String SITIO = "https://mangas.codearctraducciones.com";
    private final Handler reloj = new Handler(Looper.getMainLooper());
    private Dialog ventana;
    private WebView web;
    private TextView aviso;
    private Button acceso;
    private String ruta, script, sesion;
    private PluginCall pendiente;
    private int indice, total;

    private String sesionActual() {
        String cookies = CookieManager.getInstance().getCookie(APP + "/");
        if (cookies != null) for (String c : cookies.split(";")) {
            if (c.trim().startsWith("lector_total_session=")) return c.trim();
        }
        return "";
    }

    private boolean vigente() {
        String url = getBridge().getWebView().getUrl();
        return url != null && url.startsWith(APP + "/lectura-privada?")
            && sesion != null && sesion.equals(sesionActual());
    }

    @PluginMethod
    public void abrir(PluginCall call) {
        String obra = call.getString("obra", ""), cap = call.getString("capitulo", "");
        int cuenta = call.getInt("cuenta", 0);
        if (!obra.matches("[0-9]{6,9}") || !cap.matches("[0-9]{1,6}(\\.[0-9]{1,4})?") || cuenta < 1) {
            call.reject("Parámetros inválidos"); return;
        }
        getActivity().runOnUiThread(() -> {
            if (pendiente != null || web != null) { call.reject("Hay una lectura activa"); return; }
            pendiente = call;
            sesion = sesionActual();
            if (sesion.isEmpty() || !vigente()) { cerrarTodo("Sesión inválida"); return; }
            String ua = getBridge().getWebView().getSettings().getUserAgentString();
            String cookie = sesion;
            ruta = "/reader/" + obra + "/" + cap + "/cascade";
            new Thread(() -> {
                try {
                    HttpsURLConnection c = (HttpsURLConnection) new URL(APP + "/api/lectura-privada/permiso").openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(10000);
                    c.setReadTimeout(12000);
                    c.setUseCaches(false);
                    c.setRequestProperty("Cookie", cookie);
                    c.setRequestProperty("User-Agent", ua);
                    c.setRequestProperty("X-Cuenta", String.valueOf(cuenta));
                    try {
                        if (c.getResponseCode() != 204) throw new java.io.IOException();
                    } finally { c.disconnect(); }
                    try (Scanner s = new Scanner(getContext().getAssets().open("lecturaPrivada.js"), "UTF-8")) {
                        String codigo = s.useDelimiter("\\A").next();
                        reloj.post(() -> {
                            if (pendiente != call) return;
                            if (!vigente()) { cerrarTodo("Sesión inválida"); return; }
                            script = codigo;
                            iniciar();
                        });
                    }
                } catch (Exception e) {
                    reloj.post(() -> { if (pendiente == call) cerrarTodo("No se pudo validar la cuenta"); });
                }
            }).start();
        });
    }

    private void iniciar() {
        indice = total = 0;
        ventana = new Dialog(getActivity(), android.R.style.Theme_DeviceDefault_NoActionBar);
        LinearLayout contenedor = new LinearLayout(getActivity());
        contenedor.setOrientation(LinearLayout.VERTICAL);
        aviso = new TextView(getActivity());
        aviso.setPadding(32, 32, 32, 24);
        aviso.setText("Preparando capítulo en MangaTotal… Si Code Arc pide verificar tu acceso, abrí la verificación.");
        contenedor.addView(aviso);
        acceso = new Button(getActivity());
        acceso.setText("Verificar acceso en Code Arc");
        contenedor.addView(acceso);
        // Ventana separada sin inyectar el puente Capacitor en el sitio externo.
        web = new WebView(getActivity());
        WebSettings ajustes = web.getSettings();
        ajustes.setJavaScriptEnabled(true);
        ajustes.setDomStorageEnabled(true);
        ajustes.setAllowFileAccess(false);
        ajustes.setAllowContentAccess(false);
        ajustes.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView vista, WebResourceRequest req) {
                return req.isForMainFrame() && !req.getUrl().toString().startsWith(SITIO + "/");
            }
        });
        // Mantener el tamaño de la página para que cargue las imágenes diferidas.
        // El sitio solo se muestra si el usuario necesita completar la verificación.
        FrameLayout marco = new FrameLayout(getActivity());
        marco.addView(web);
        TextView espera = new TextView(getActivity());
        espera.setBackgroundColor(0xff0a0a0f);
        espera.setGravity(android.view.Gravity.CENTER);
        espera.setText("Esperando las páginas de Code Arc…");
        espera.setClickable(true);
        marco.addView(espera);
        acceso.setOnClickListener(v -> {
            espera.setVisibility(android.view.View.GONE);
            acceso.setVisibility(android.view.View.GONE);
        });
        contenedor.addView(marco, new LinearLayout.LayoutParams(-1, 0, 1));
        Button cancelar = new Button(getActivity());
        cancelar.setText("Cancelar");
        cancelar.setOnClickListener(v -> cerrarTodo("Cancelado"));
        contenedor.addView(cancelar);
        ventana.setContentView(contenedor);
        ventana.setOnCancelListener(v -> cerrarTodo("Cancelado"));
        ventana.show();
        web.loadUrl(SITIO + ruta);
        esperar();
    }

    @PluginMethod
    public void siguiente(PluginCall call) {
        reloj.post(() -> {
            if (web == null || pendiente != null) { call.reject("Lectura no disponible"); return; }
            pendiente = call;
            esperar();
        });
    }

    private void esperar() {
        reloj.removeCallbacksAndMessages(null);
        reloj.postDelayed(() -> cerrarTodo("Code Arc no entregó el capítulo completo"), indice == 0 ? 180000 : 30000);
        revisar();
    }

    private void revisar() {
        if (!vigente()) { cerrarTodo("Sesión inválida"); return; }
        PluginCall actual = pendiente;
        web.evaluateJavascript(script + "('" + ruta + "'," + indice + ")", resultado -> {
            if (actual != pendiente) return;
            if (!vigente()) { cerrarTodo("Sesión inválida"); return; }
            if (resultado == null || resultado.equals("null")) {
                reloj.postDelayed(this::revisar, 550);
                return;
            }
            try {
                JSObject pagina = new JSObject(resultado);
                int n = pagina.getInt("total");
                if (n < 1 || n > 400 || (indice > 0 && n != total)) throw new IllegalArgumentException();
                total = n;
                acceso.setVisibility(android.view.View.GONE);
                aviso.setText("Preparando página " + (++indice) + " de " + total);
                pendiente = null;
                reloj.removeCallbacksAndMessages(null);
                if (indice == total) cerrarTodo("");
                else reloj.postDelayed(() -> cerrarTodo("Lectura interrumpida"), 30000);
                actual.resolve(pagina);
            } catch (Exception e) { cerrarTodo("No se pudo leer la página en MangaTotal"); }
        });
    }

    @PluginMethod
    public void cerrar(PluginCall call) {
        getActivity().runOnUiThread(() -> { cerrarTodo("Cancelado"); call.resolve(); });
    }

    private void cerrarTodo(String motivo) {
        reloj.removeCallbacksAndMessages(null);
        if (pendiente != null) pendiente.reject(motivo);
        pendiente = null;
        sesion = null;
        if (ventana != null) ventana.dismiss();
        ventana = null;
        if (web != null) web.destroy();
        web = null;
        aviso = null;
        acceso = null;
    }

    @Override protected void handleOnDestroy() { cerrarTodo("Cancelado"); }
}
