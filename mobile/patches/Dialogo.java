package app.mangatotal.android;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

final class Dialogo {
    final int x, y, w, h;
    final String texto;
    final int bloque;
    final List<Dialogo> lineas = new ArrayList<>();

    Dialogo(int x, int y, int w, int h, String texto) {
        this(x, y, w, h, texto, -1);
    }

    Dialogo(int x, int y, int w, int h, String texto, int bloque) {
        this.bloque = bloque;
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

    private static final java.util.regex.Pattern CORTE = java.util.regex.Pattern.compile(
        "(?i)\\b([a-z]+)[ \\t]*\\r?\\n[ \\t]*([a-z]+)\\b");
    // Sin guion solo se reconstruyen palabras conocidas. «All right» y
    // «a part», por ejemplo, pueden ser dos palabras perfectamente válidas.
    private static final java.util.Set<String> PALABRAS = new java.util.HashSet<>(java.util.Arrays.asList(
        "awakening", "awakened", "ability", "abilities", "adventurer", "attack", "battle",
        "believe", "charges", "cooldown", "damage", "dungeon", "equipment", "experience",
        "inventory", "kidding", "level", "magic", "mana", "monster", "monsters", "necromancer",
        "powerful", "reincarnated", "reincarnation", "regression", "summoning", "sword",
        "system", "teleport", "tomorrow", "understand", "villain", "villainess", "whatever"));

    static String ingles(String s) {
        String t = s.replaceAll("[’‘ʼ´\u0060]", "'").replaceAll("(?i)(?<=[a-z])\\s*'\\s*(?=(?:s|m|d|re|ve|ll|t)\\b)", "'")
            .replaceAll("(?i)\\b(we|you|they)\\s+(re)\\b(?!-)", "$1'$2")
            .replaceAll("(?i)\\bpe+p+a+w+\\b", s.equals(s.toUpperCase(Locale.ROOT)) ? "GRANDPA" : "Grandpa")
            .replaceAll("(?i)\\b(ca|do|does|did|is|are|was|were|have|has|had|could|would|should)\\s+(n)'?(t)\\b", "$1$2'$3")
            .replaceAll("(?i)\\b(I)\\s+(M)\\b", "$1'$2");
        java.util.regex.Matcher m = CORTE.matcher(t);
        int desde = 0;
        StringBuilder r = new StringBuilder();
        while (m.find(desde)) {
            String palabra = m.group(1) + m.group(2);
            if (PALABRAS.contains(palabra.toLowerCase(Locale.ROOT))) {
                r.append(t, desde, m.start()).append(palabra);
                desde = m.end();
            } else {
                r.append(t, desde, m.start(2));
                desde = m.start(2);
            }
        }
        return r.append(t.substring(desde)).toString();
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
        boolean mismo = bloque >= 0 && bloque == b.bloque;
        boolean corte = texto.endsWith("-") || texto.endsWith("\u00ad");
        boolean centrado = Math.abs(2*x+w-2*b.x-b.w) < (mismo ? 0.7 : 0.55) * Math.max(w,b.w);
        boolean alineado = mismo && Math.abs(x-b.x) < 0.55 * Math.min(h,b.h);
        if (dx <= 0 || -dy > 1.45 * Math.min(h, b.h)) return false;
        // Una contracción o un guion no cierran la frase aunque el OCR
        // separe la última palabra enfatizada en un bloque más grande.
        boolean pendiente = corte || texto.matches("(?is).*\\b(?:we|you|they)\\s*['’´]?\\s*re\\s*$");
        return dy <= 0.32 * Math.min(h, b.h) && -dy <= (pendiente && centrado ? 1.45 : mismo ? 0.95 : 0.65) * Math.min(h, b.h) &&
            dx >= 0.72 * Math.min(w, b.w) && (centrado || alineado) &&
            Math.max(h,b.h) <= (pendiente ? 2.4 : 1.9) * Math.min(h,b.h) && !texto.trim().matches("(?s).*[.!?。！？]$");
    }

    // Una segunda lectura ampliada puede repetir una línea completa o solo
    // algunas palabras. No volver a traducir ni pintar encima de la primera.
    static boolean nuevaLinea(List<Dialogo> anteriores, Dialogo nueva) {
        for (Dialogo d : anteriores) {
            int dx = Math.min(d.x+d.w, nueva.x+nueva.w) - Math.max(d.x, nueva.x);
            int dy = Math.min(d.y+d.h, nueva.y+nueva.h) - Math.max(d.y, nueva.y);
            if (dx >= 0.35 * Math.min(d.w, nueva.w) && dy >= 0.45 * Math.min(d.h, nueva.h)) return false;
        }
        return true;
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
                String unido = "en".equals(idioma) ? ingles(s.toString()) : s.toString();
                if (unido.codePoints().noneMatch(Character::isLetter)) continue;
                Dialogo grupo = new Dialogo(izq, arriba, der-izq, abajo-arriba, normalizar(unido));
                grupo.lineas.addAll(unidas);
                salida.add(grupo);
            }
        }
        return salida;
    }
}
