package app.mangatotal.android;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

final class Dialogo {
    final int x, y, w, h;
    final String texto;
    final List<Dialogo> lineas = new ArrayList<>();

    Dialogo(int x, int y, int w, int h, String texto) {
        this.x = x;
        this.y = y;
        this.w = w;
        this.h = h;
        this.texto = texto;
    }

    static boolean oriental(String s) {
        return s.codePoints().anyMatch(c -> (c >= 0x3040 && c <= 0x30ff) ||
            (c >= 0x3400 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af));
    }

    static String normalizar(String s) {
        // El OCR suele conservar los guiones de fin de renglón y las mayúsculas
        // de imprenta. No alterar siglas cortas ni guiones dentro de una línea.
        String t = s.replaceAll("(?<=\\p{L})[-\\u00ad][ \\t]*[\\r\\n]+[ \\t]*(?=\\p{L})", "")
            .replaceAll("(?<=[\\u3040-\\u30ff\\u3400-\\u9fff])\\s+(?=[\\u3040-\\u30ff\\u3400-\\u9fff])", "")
            .replaceAll("\\s+", " ").replaceAll(" +([,.!?;:])", "$1").trim();
        if (!oriental(t) && t.length() > 5 && t.equals(t.toUpperCase(Locale.ROOT))) {
            t = t.substring(0, 1) + t.substring(1).toLowerCase(Locale.ROOT);
            t = t.replaceAll("\\bi\\b", "I");
        }
        return t;
    }

    private boolean continua(Dialogo b, boolean vertical) {
        int dx = Math.min(x + w, b.x + b.w) - Math.max(x, b.x);
        int dy = Math.min(y + h, b.y + b.h) - Math.max(y, b.y);
        if (texto.length() + b.texto.length() > 600) return false;
        if (vertical) {
            return dx <= 0 && -dx <= 0.55 * Math.min(w, b.w) &&
                dy >= 0.75 * Math.max(h, b.h) && h > 2 * w && b.h > 2 * b.w;
        }
        // La coincidencia del centro impide unir diálogos de viñetas contiguas.
        return dy <= 0.22 * Math.min(h, b.h) && -dy <= 0.65 * Math.min(h, b.h) &&
            dx >= 0.8 * Math.min(w, b.w) && Math.abs(2*x+w-2*b.x-b.w) < 0.45 * Math.max(w,b.w) &&
            Math.max(h,b.h) <= 1.9 * Math.min(h,b.h) && !texto.trim().matches("(?s).*[.!?。！？]$");
    }

    static List<Dialogo> agrupar(List<Dialogo> partes, String idioma) {
        List<Dialogo> salida = new ArrayList<>();
        // Primero las columnas (orden de lectura), después los renglones.
        for (boolean vertical : new boolean[]{true, false}) {
            List<Dialogo> lista = new ArrayList<>();
            for (Dialogo d : partes) {
                boolean columna = ("ja".equals(idioma) || "zh".equals(idioma)) && d.h > 2*d.w && oriental(d.texto);
                if (columna == vertical) lista.add(d);
            }
            lista.sort(Comparator.comparingInt(d -> vertical ? -d.x : d.y));
            boolean[] usada = new boolean[lista.size()];
            for (int i = 0; i < lista.size(); i++) {
                if (usada[i]) continue;
                Dialogo prev = lista.get(i);
                int izq = prev.x, arriba = prev.y, der = izq + prev.w, abajo = arriba + prev.h;
                StringBuilder s = new StringBuilder(prev.texto);
                List<Dialogo> unidas = new ArrayList<>();
                unidas.add(prev);
                for (int j = i+1; j < lista.size() && s.length() < 600; j++) {
                    Dialogo d = lista.get(j);
                    if (usada[j] || !prev.continua(d, vertical)) continue;
                    usada[j] = true;
                    unidas.add(d);
                    s.append('\n').append(d.texto);
                    izq = Math.min(izq, d.x);
                    arriba = Math.min(arriba, d.y);
                    der = Math.max(der, d.x+d.w);
                    abajo = Math.max(abajo, d.y+d.h);
                    prev = d;
                }
                Dialogo grupo = new Dialogo(izq, arriba, der-izq, abajo-arriba, normalizar(s.toString()));
                grupo.lineas.addAll(unidas);
                salida.add(grupo);
            }
        }
        return salida;
    }
}
