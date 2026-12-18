"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { franjas, motor, nombreCache, traducir, type Bloque, type Franja } from "./traducirPagina";

const idiomas = { en: "Inglés", ja: "Japonés", ko: "Coreano", zh: "Chino" };
const selector = '[data-od-id="cascade-reader"] [data-page] img, [data-od-id="rtl-reader"] > img';
type Capa = Franja & { bloques: Bloque[] };

function Texto({ capa }: { capa: Capa }) {
  const { img, bloques, ancho, total, y } = capa;
  if (!img.parentElement || !bloques.length || img.currentSrc !== capa.src) return null;
  const escala = img.clientWidth / ancho;
  return createPortal(
    <div className="pointer-events-none absolute overflow-hidden" data-traduccion=""
      style={{ top: img.offsetTop, left: img.offsetLeft, width: img.clientWidth, height: img.clientHeight }}>
      {bloques.map((b, i) => {
        const w = Math.min(ancho, Math.max(b.w, 68 / escala));
        const x = Math.min(ancho - w, Math.max(0, b.x + (b.w - w) / 2));
        const tam = Math.sqrt(w * b.h / Math.max(1, b.texto.length * 0.65)) * escala;
        return <button key={i} type="button" title="Tocá para ver el original"
          onClick={e => {
            e.stopPropagation();
            const boton = e.currentTarget;
            boton.style.opacity = "0";
            window.setTimeout(() => { boton.style.opacity = "1"; }, 2400);
          }}
          className="pointer-events-auto absolute rounded bg-white px-1 py-0.5 text-center font-semibold text-black shadow-sm"
          style={{ left: x * escala, top: ((b.y + y + b.h / 2) / total) * 100 + "%",
            width: w * escala, minHeight: b.h * escala, transform: "translateY(-50%)",
            fontSize: Math.max(10, Math.min(16, tam)), lineHeight: 1.1, overflowWrap: "anywhere" }}>
          {b.texto}
        </button>;
      })}
    </div>, img.parentElement
  );
}

export default function TraductorLocal({ cuenta }: { cuenta: number }) {
  const clave = "mt:traductor:" + cuenta;
  const [idioma, elegir] = useState(() => {
    try { const i = localStorage.getItem(clave); return i && Object.hasOwn(idiomas, i) ? i : ""; }
    catch { return ""; }
  });
  const [capas, pintar] = useState<Capa[]>([]);
  const [estado, avisar] = useState("");
  const [intento, reintentar] = useState(0);
  const disponible = !!motor()?.procesar;

  useEffect(() => {
    pintar([]);
    avisar("");
    if (!disponible || !idioma) return;
    const control = new AbortController();
    const { signal } = control;
    const proximas = new Set<HTMLImageElement>();
    let hechas: Capa[] = [];
    let ocupado = false;
    let temporizador = 0;
    let fallos = 0;

    // El lector decide qué páginas cargar. No se fuerza la precarga de imágenes.
    function programar() {
      if (signal.aborted || document.hidden || ocupado || fallos >= 2) return;
      window.clearTimeout(temporizador);
      temporizador = window.setTimeout(procesar, 100);
    }
    async function procesar() {
      if (document.hidden || signal.aborted || ocupado) return;
      const cola: { f: Franja; distancia: number }[] = [];
      for (const img of proximas) {
        if (!img.isConnected || !img.complete || !img.naturalWidth || !img.clientWidth) continue;
        const rect = img.getBoundingClientRect();
        for (const f of franjas(img)) {
          const arriba = rect.top + rect.height * f.y / f.total;
          const abajo = arriba + rect.height * f.alto / f.total;
          if (abajo < -innerHeight || arriba > innerHeight * 3) continue;
          const distancia = Math.max(0, arriba - innerHeight, -abajo * 2);
          cola.push({ f, distancia });
        }
      }
      const misma = (c: Capa, f: Franja) => c.img === f.img && c.src === f.src && c.y === f.y;
      const conservadas = hechas.filter(c => cola.some(({ f }) => misma(c, f)));
      if (conservadas.length !== hechas.length) pintar(hechas = conservadas);
      const siguiente = cola.sort((a, b) => a.distancia - b.distancia)
        .find(({ f }) => !hechas.some(c => misma(c, f)));
      if (!siguiente) return;
      ocupado = true;
      const f = siguiente.f;
      avisar("Preparando modelos y traducción…");
      try {
        const bloques = await traducir(f, idioma, cuenta, signal);
        if (signal.aborted) return;
        fallos = 0;
        if (f.img.isConnected && f.img.currentSrc === f.src) {
          hechas = [...hechas, { ...f, bloques }];
          pintar(hechas);
        }
        avisar(bloques.length ? "Tocá un texto para ver el original." : "Sin texto traducible en la última franja.");
      } catch (err) {
        if (signal.aborted) return;
        fallos++;
        hechas.push({ ...f, bloques: [] });
        avisar(err instanceof Error ? err.message : "Revisá el Wi-Fi y los Servicios de Google Play.");
      } finally {
        ocupado = false;
        programar();
      }
    }
    const visor = new IntersectionObserver(entradas => {
      for (const e of entradas) {
        const img = e.target as HTMLImageElement;
        if (e.isIntersecting) proximas.add(img);
        else proximas.delete(img);
      }
      programar();
    }, { rootMargin: "100% 0px 200%" });
    function observar() {
      document.querySelectorAll(selector).forEach(img => visor.observe(img));
      for (const img of proximas) if (!img.isConnected) proximas.delete(img);
      programar();
    }
    const cambios = new MutationObserver(eventos => {
      for (const evento of eventos) {
        for (const nodo of evento.removedNodes) {
          if (nodo instanceof HTMLImageElement) visor.unobserve(nodo);
        }
        if ([...evento.addedNodes, ...evento.removedNodes].some(n => n instanceof Element &&
          (n.matches("img") || n.querySelector("img")))) { observar(); break; }
      }
    });
    cambios.observe(document.body, { childList: true, subtree: true });
    observar();
    document.addEventListener("load", programar, { capture: true, signal });
    document.addEventListener("visibilitychange", programar, { signal });
    window.addEventListener("scroll", programar, { passive: true, signal });
    window.addEventListener("resize", () => { pintar([...hechas]); programar(); }, { signal });
    return () => {
      control.abort();
      visor.disconnect();
      cambios.disconnect();
      clearTimeout(temporizador);
      void motor()?.liberar().catch(() => {});
    };
  }, [cuenta, disponible, idioma, intento]);

  if (!disponible) return null;
  return <section className="mt-4 border-t border-line pt-3 text-sm">
    <label className="flex items-center justify-between gap-2">Traducir al español
      <select className="min-h-11 rounded-lg border border-line bg-canvas px-3" value={idioma}
        onChange={e => {
          elegir(e.target.value);
          try { localStorage.setItem(clave, e.target.value); } catch { /* Solo esta sesión. */ }
        }}>
        <option value="">Desactivado</option>
        {Object.entries(idiomas).map(([id, texto]) => <option key={id} value={id}>{texto}</option>)}
      </select>
    </label>
    <p className="mt-2 text-xs text-subtle">Traducción automática de Google · Primera descarga con Wi-Fi. Seleccioná el idioma del original.</p>
    <p role="status" className="mt-1 text-xs text-accent-ink">{estado}</p>
    <div className="flex justify-between">
      <button className="min-h-11 text-xs" onClick={async () => {
        try { await caches.delete(nombreCache(cuenta)); avisar("Caché de textos borrada."); }
        catch { avisar("No se pudo borrar la caché."); }
      }}>Borrar traducciones</button>
      {idioma && <button className="min-h-11 text-xs" onClick={() => reintentar(n => n + 1)}>Reintentar</button>}
    </div>
    {capas.map((c, i) => <Texto key={i} capa={c} />)}
  </section>;
}
