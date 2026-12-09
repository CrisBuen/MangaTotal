"use client";

import { useEffect, useRef, useState } from "react";
import type { ReadingMode } from "./types";

export function RuedaPaginas({ pagina, total, visible, modo, ir }: {
  pagina: number; total: number; visible: boolean; modo: ReadingMode; ir: (n: number) => void;
}) {
  const [activa, setActiva] = useState(false);
  const gesto = useRef<{ y: number; pagina: number; recorrido: number; arrastrando: boolean; salto: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelarEspera = () => { if (timer.current !== null) clearTimeout(timer.current); };
  useEffect(() => cancelarEspera, []);

  function navegar(n: number) {
    const destino = Math.min(total, Math.max(1, Math.round(n)));
    if (modo === "cascade") {
      const el = document.querySelector<HTMLElement>(`[data-od-id="cascade-reader"] [data-page="${destino}"]`);
      if (!el) return;
      window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 56, behavior: "instant" });
    }
    ir(destino);
  }
  function soltar() {
    cancelarEspera();
    gesto.current = null;
    setActiva(false);
  }

  if ((!visible && !activa) || total < 2) return null;
  const ayuda = "Arrastrá para cambiar de página o mantené pulsado para ir a la última.";
  return (
    <div className="fixed right-2 top-1/2 z-40 flex h-[min(34dvh,210px)] w-12 -translate-y-1/2 flex-col items-center justify-center">
      <div className="pointer-events-none absolute inset-y-5 w-1 rounded-full bg-white/40" />
      <button type="button" role="slider" aria-label="Página del capítulo" aria-orientation="vertical"
        aria-valuemin={1} aria-valuemax={total} aria-valuenow={pagina} aria-valuetext={`Página ${pagina} de ${total}`}
        title={ayuda} aria-description={ayuda}
        className="absolute grid h-11 w-11 touch-none select-none place-content-center rounded-full border border-line bg-panel text-center font-mono text-xs font-bold text-ink shadow-md focus-visible:outline-accent"
        style={{ top: `calc((100% - 2.75rem) * ${(pagina - 1) / (total - 1)})` }}
        onKeyDown={e => {
          const n = ({ Home: 1, End: total, ArrowUp: pagina - 1, ArrowDown: pagina + 1,
            ArrowLeft: pagina - 1, ArrowRight: pagina + 1 } as Record<string, number>)[e.key];
          if (n !== undefined) { e.preventDefault(); e.stopPropagation(); navegar(n); }
        }}
        onContextMenu={e => e.preventDefault()}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setActiva(true);
          gesto.current = { y: e.clientY, pagina, recorrido: Math.max(1, e.currentTarget.parentElement!.clientHeight - e.currentTarget.offsetHeight), arrastrando: false, salto: false };
          timer.current = setTimeout(() => {
            if (gesto.current) { gesto.current.salto = true; navegar(total); }
          }, 550);
        }}
        onPointerMove={e => {
          const g = gesto.current;
          if (!g || !e.isPrimary || g.salto) return;
          const delta = e.clientY - g.y;
          if (!g.arrastrando && Math.abs(delta) < 4) return;
          g.arrastrando = true;
          cancelarEspera();
          navegar(g.pagina + delta * (total - 1) / g.recorrido);
        }}
        onPointerUp={soltar} onPointerCancel={soltar} onLostPointerCapture={soltar}>
        <span>{pagina}</span><span className="border-t border-line text-[9px] text-subtle">{total}</span>
      </button>
    </div>
  );
}
