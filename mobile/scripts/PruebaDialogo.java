package app.mangatotal.android;

import java.util.Arrays;
import java.util.List;
import java.util.ArrayList;

public class PruebaDialogo {
    private static void comprobar(boolean ok, String caso) {
        if (!ok) throw new AssertionError(caso);
    }
    public static void main(String[] args) {
        List<Dialogo> lineas = Dialogo.agrupar(Arrays.asList(
            new Dialogo(10, 50, 100, 30, "TOMORROW?"),
            new Dialogo(200, 50, 100, 30, "HELLO!"),
            new Dialogo(10, 10, 100, 30, "ARE YOU COMING")), "en");
        comprobar(lineas.size() == 2, "Globos independientes");
        comprobar(lineas.get(0).texto.equals("Are you coming tomorrow?"), "Orden horizontal");
        comprobar(lineas.get(0).h == 70, "Altura conjunta");
        List<Dialogo> globo = Dialogo.agrupar(Arrays.asList(
            new Dialogo(45, 12, 45, 24, "CAN"),
            new Dialogo(9, 33, 115, 23, "YOU GIVE"),
            new Dialogo(12, 59, 110, 25, "ME A HAND?")), "en");
        comprobar(globo.size() == 1 && globo.get(0).texto.equals("Can you give me a hand?"), "Diálogo completo");
        comprobar(globo.get(0).lineas.size() == 3 && globo.get(0).lineas.get(0).w == 45, "Fondo por línea");
        comprobar(Dialogo.normalizar("A trans-\nlation.").equals("A translation."), "Guion de final de línea");
        comprobar(Dialogo.normalizar("One-way ticket").equals("One-way ticket"), "Guion interior");
        List<Dialogo> cargos = Dialogo.agrupar(Arrays.asList(
            new Dialogo(10, 0, 125, 20, "I ' M GONNA PRESS", 1),
            new Dialogo(10, 34, 55, 20, "CHAR", 1),
            new Dialogo(10, 58, 130, 20, "GES AGAINST", 1),
            new Dialogo(15, 84, 110, 20, "ALL OF YOU!", 1),
            new Dialogo(160, 33, 50, 20, "WAIT!", 2)), "en");
        comprobar(cargos.size() == 2 && cargos.get(0).texto.equals("I'm gonna press charges against all of you!"),
            "Recuperar la frase sin absorber el globo vecino");
        comprobar(Dialogo.ingles("ALL\nRIGHT\nDUN\nGEON").equals("ALL\nRIGHT\nDUNGEON"), "Corte sin guion");
        comprobar(Dialogo.ingles("DON ’ T").equals("DON'T"), "Apóstrofo separado");
        comprobar(Dialogo.ingles("I M HERE").equals("I'M HERE"), "Apóstrofo perdido");
        List<Dialogo> llegada = Dialogo.agrupar(Arrays.asList(
            new Dialogo(20, 20, 92, 16, "PEEPAAW", 1),
            new Dialogo(25, 40, 80, 16, "WE´RE", 1),
            new Dialogo(21, 75, 90, 25, "HERE!", 2)), "en");
        comprobar(llegada.size()==1 && llegada.get(0).texto.equals("Grandpa we're here!"), "Apodo y final enfatizado");
        comprobar(!Dialogo.nuevaLinea(llegada.get(0).lineas, new Dialogo(23, 76, 50, 23, "HERE")), "Sin duplicar OCR");
        comprobar(Dialogo.nuevaLinea(llegada.get(0).lineas, new Dialogo(23, 101, 50, 23, "HELLO")), "Línea omitida");
        String visita = "EVERY\nYEAR, SAK\nLOOKS\nFORWARD\nTO VISIT-\nING MY\nHOUSE\nUP HERE\nIN THE\nMOUN-\nTAINS.";
        comprobar(Dialogo.normalizar(Dialogo.ingles(visita)).equals("Every year, sak looks forward to visiting my house up here in the mountains."), "Globo estrecho con dos cortes");
        List<Dialogo> nivel = Dialogo.agrupar(Arrays.asList(
            new Dialogo(10, 0, 90, 20, "YOU GAINED", 1),
            new Dialogo(40, 24, 30, 20, "300", 1),
            new Dialogo(40, 47, 30, 20, "XP!", 1),
            new Dialogo(10, 150, 40, 20, "123", 2)), "en");
        comprobar(nivel.size() == 1 && nivel.get(0).texto.equals("You gained 300 xp!"), "Cantidad entre líneas");
        comprobar(Dialogo.normalizar("你好\n世界").equals("你好世界"), "Chino sin espacios");
        comprobar(Dialogo.normalizar("안녕\n하세요").equals("안녕 하세요"), "Coreano");
        List<Dialogo> columnas = Dialogo.agrupar(Arrays.asList(
            new Dialogo(20, 10, 20, 90, "です"),
            new Dialogo(44, 10, 20, 90, "元気")), "ja");
        comprobar(columnas.size() == 1 && columnas.get(0).texto.equals("元気です"), "Columnas japonesas");
        List<Dialogo> muchos = new ArrayList<>();
        for (int i = 0; i < 80; i++) muchos.add(new Dialogo(5, 20*i, 50, 10, "Test."));
        comprobar(Dialogo.agrupar(muchos, "en").size() == 80, "Sin corte a los 60 bloques");
        System.out.println("OK: diálogos, orden, guiones y cuatro idiomas");
    }
}
