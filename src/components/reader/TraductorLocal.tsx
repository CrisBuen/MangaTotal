"use client";

import { useEffect, useMemo, useState } from "react";
import { componer, distribuir } from "./ajusteTraduccion";
import { createPortal } from "react-dom";
import { iniciarBergamot } from "./bergamot";
import { franjas, motor, nombreCache, traducir, type Bloque, type Franja } from "./traducirPagina";

const idiomas = { en: "Inglés", ja: "Japonés", ko: "Coreano", zh: "Chino" };
const selector = '[data-od-id="cascade-reader"] [data-page] img, [data-od-id="rtl-reader"] > img';
type Capa = Franja & { bloques: Bloque[] };

function Texto({ capa, idioma }: { capa: Capa; idioma: string }) {
  const { img, bloques, ancho, alto, total, y } = capa;
  const [ampliado, ampliar] = useState<number | null>(null);
  const escalaX = img.clientWidth / ancho, escalaY = img.clientHeight / total;
  const cajas = useMemo(() => distribuir(bloques, ancho, alto, idioma === "ja" || idioma === "zh")
    .map(b => ({ ...b, ajuste: componer(b.texto, b.w * escalaX, b.h * escalaY) })),
    [bloques, ancho, alto, idioma, escalaX, escalaY]);

  useEffect(() => {
    if (ampliado === null) return;
    const timer = window.setTimeout(() => ampliar(null), 4500);
    return () => clearTimeout(timer);
  }, [ampliado]);

  if (!img.parentElement || !cajas.length || img.currentSrc !== capa.src) return null;
  const activa = ampliado === null ? undefined : cajas[ampliado];
  return createPortal(
    <div className="pointer-events-none absolute overflow-hidden" data-traduccion=""
      style={{ top: img.offsetTop + y * escalaY, left: img.offsetLeft, width: img.clientWidth, height: alto * escalaY }}>
      {cajas.map((b, i) => {
        const { ajuste } = b;
        const w = b.w * escalaX, h = b.h * escalaY;
        return <button key={i} type="button" aria-label={b.texto}
          title="Tocá para ver el original" onClick={e => {
            e.stopPropagation();
            ampliar(ampliado === i ? null : i);
          }}
          className="pointer-events-auto absolute overflow-hidden border-0 p-0 text-black"
          style={{ left: b.x * escalaX, top: b.y * escalaY, width: w, height: h,
            minHeight: 0, minWidth: 0, opacity: ampliado === i ? 0 : 1,
            background: "transparent" }}>
          {ajuste ? <svg aria-hidden="true" width="100%" height="100%" className="block"
            viewBox={`0 0 ${w} ${h}`} fill="#111" fontFamily="sans-serif" fontWeight="600" fontSize={ajuste.tam}
            stroke="white" strokeWidth={ajuste.tam * 0.34} strokeLinejoin="round" paintOrder="stroke fill">
            {b.partes.flatMap(p => p.lineas ?? []).map(([x, top, anchoLinea, altoLinea, color], j) => {
              const margen = Math.min(3, Math.max(1, Math.floor(altoLinea / 8)));
              return color && <rect key={"linea" + j} stroke="none" fill={color}
                x={(x - b.x - margen) * escalaX} y={(top - b.y - margen) * escalaY}
                width={(anchoLinea + 2*margen) * escalaX} height={(altoLinea + 2*margen) * escalaY} rx="1" />;
            })}
            {ajuste.lineas.map((linea, n) => <text key={n} x={w / 2} textAnchor="middle"
              y={h / 2 + (n - (ajuste.lineas.length - 1) / 2) * ajuste.tam * 1.12 + ajuste.tam * 0.34}>
              {linea}
            </text>)}
          </svg> : null}
        </button>;
      })}
      {activa && (!activa.ajuste || activa.ajuste.tam < 10) && createPortal(
        <button type="button" onClick={e => { e.stopPropagation(); ampliar(null); }}
          className="fixed inset-x-5 z-50 mx-auto max-h-[30dvh] max-w-sm overflow-auto rounded-xl bg-black/95 p-3 text-center text-base text-white"
          style={img.getBoundingClientRect().top + (y + activa.y) * escalaY > innerHeight / 2
            ? { top: "max(4rem, env(safe-area-inset-top))" } : { bottom: "max(5rem, env(safe-area-inset-bottom))" }}>
          {activa.texto}
        </button>, document.body)}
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
  const compatible = !!motor()?.modelo;
  const [mejorado, cambiarMotor] = useState(() => {
    try { return localStorage.getItem(clave + ":motor") !== "basico"; }
    catch { return true; }
  });
  const [respaldo, avisarRespaldo] = useState(false);

  useEffect(() => {
    pintar([]);
    avisarRespaldo(false);
    avisar("");
    if (!disponible || !idioma) return;
    const control = new AbortController();
    const { signal } = control;
    let bergamot: Awaited<ReturnType<typeof iniciarBergamot>> | undefined;
    let usarBergamot = compatible && mejorado;
    // Una página en caché o resuelta con el glosario no necesita abrir el modelo.
    async function alternativo(frases: string[]) {
      try {
        if (!bergamot) {
          avisar("Preparando Bergamot en el dispositivo…");
          const { directorio } = await motor()!.modelo!();
          signal.throwIfAborted();
          bergamot = await iniciarBergamot(directorio, signal);
        }
        return await bergamot(frases);
      } catch (error) {
        if (!signal.aborted) {
          usarBergamot = false;
          avisarRespaldo(true);
        }
        throw error;
      }
    }
    const proximas = new Set<HTMLImageElement>();
    let hechas: Capa[] = [];
    let ocupado = false;
    let temporizador = 0;
    const fallos = new WeakMap<Franja, number>();

    // El lector decide qué páginas cargar. No se fuerza la precarga de imágenes.
    function programar() {
      if (signal.aborted || document.hidden || ocupado || temporizador) return;
      // El desplazamiento continuo no debe posponer indefinidamente el OCR.
      temporizador = requestAnimationFrame(() => {
        temporizador = 0;
        void procesar();
      });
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
        const bloques = await traducir(f, idioma, cuenta, signal, usarBergamot ? alternativo : undefined);
        if (signal.aborted) return;
        fallos.delete(f);
        if (f.img.isConnected && f.img.currentSrc === f.src) {
          hechas = [...hechas, { ...f, bloques }];
          pintar(hechas);
        }
        avisar(bloques.length ? "Tocá un texto para ver el original y ampliar las traducciones pequeñas." : "Sin texto traducible en la última franja.");
      } catch (err) {
        if (signal.aborted) return;
        // Un error en una imagen no debe detener el resto del capítulo.
        const intentos = (fallos.get(f) ?? 0) + 1;
        fallos.set(f, intentos);
        if (intentos >= 2) hechas = [...hechas, { ...f, bloques: [] }];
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
      cancelAnimationFrame(temporizador);
      void motor()?.liberar().catch(() => {});
    };
  }, [cuenta, disponible, idioma, intento, mejorado, compatible]);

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
    {compatible && <label className="mt-2 flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={mejorado} onChange={e => {
        cambiarMotor(e.target.checked);
        try { localStorage.setItem(clave + ":motor", e.target.checked ? "bergamot" : "basico"); } catch { /* Solo esta sesión. */ }
      }} />
      Usar Bergamot · 21 MB por Wi-Fi
    </label>}
    <p className="mt-2 text-xs text-subtle">{respaldo ? "Bergamot no disponible. Se usa Google ML Kit. " :
      compatible && mejorado ? "Bergamot traduce del inglés al español. Para otros idiomas, Google ML Kit traduce primero al inglés. " :
      "Traducción automática de Google. "}Primera descarga con Wi-Fi.</p>
    <p role="status" className="mt-1 text-xs text-accent-ink">{estado}</p>
    <div className="flex justify-between">
      <button className="min-h-11 text-xs" onClick={async () => {
        try { await caches.delete(nombreCache(cuenta)); avisar("Caché de textos borrada."); }
        catch { avisar("No se pudo borrar la caché."); }
      }}>Borrar traducciones</button>
      {idioma && <button className="min-h-11 text-xs" onClick={() => reintentar(n => n + 1)}>Reintentar</button>}
    </div>
    {capas.map(c => <Texto key={c.src + ":" + c.y + ":" + c.img.alt} capa={c} idioma={idioma} />)}
  </section>;
}
