"use client";

import { BotonVolver } from "./BotonVolver";
import { ImagenFuente } from "@/components/fuentes/ImagenFuente";
import { EnlaceCapitulo } from "./EnlaceCapitulo";
import { useCallback, useEffect } from "react";
import { retryThroughProxy } from "./pageImage";
import { isAndroidApp } from "@/lib/appVersion";
import { usePrecargaDirecta } from "./usePrecargaMovil";
import { cargarImagenNativa, debeUsarPuenteNativo, esImagenIkigai } from "@/lib/imagenFuenteNativa";
import type { ChapterLink, ReaderPage } from "./types";

/**
 * Modo RTL paginado (manga tradicional): una página a la vez, navegación
 * invertida — mitad derecha / flecha izquierda = siguiente (docs/06 §6.3).
 */
export function RtlReader({
  pages,
  currentPage,
  onNavigate,
  nextChapter,
  prevChapter,
  seriesSlug,
  seriesHref,
}: {
  pages: ReaderPage[];
  currentPage: number;
  onNavigate: (pageNumber: number) => void;
  nextChapter: ChapterLink | null;
  prevChapter: ChapterLink | null;
  seriesSlug: string;
  /** Destino del botón "Volver": series externas no tienen slug propio. */
  seriesHref?: string;
}) {
  const total = pages.length;
  const page = pages[currentPage - 1];
  const atEnd = currentPage >= total;

  const goNext = useCallback(() => {
    if (currentPage < total) onNavigate(currentPage + 1);
  }, [currentPage, total, onNavigate]);

  const goPrev = useCallback(() => {
    if (currentPage > 1) onNavigate(currentPage - 1);
  }, [currentPage, onNavigate]);

  // teclado invertido a propósito, como un manga físico:
  // ← siguiente · → anterior
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goPrev();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goNext, goPrev]);

  usePrecargaDirecta(pages, currentPage);
  // precarga la página siguiente y subsiguiente (transición instantánea)
  useEffect(() => {
    if (isAndroidApp()) return;
    for (let i = currentPage; i < Math.min(currentPage + 2, total); i++) {
      const nextUrl = pages[i].url;
      if (esImagenIkigai(nextUrl) || debeUsarPuenteNativo(nextUrl)) {
        void cargarImagenNativa(nextUrl, { prioridad: 0 }).catch(() => {});
        continue;
      }
      const img = new Image();
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.src = nextUrl;
    }
  }, [currentPage, pages, total]);

  if (!page) return null;

  return (
    <div className="relative flex min-h-[calc(100vh-3.5rem)] flex-col items-center justify-center" data-od-id="rtl-reader">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <ImagenFuente
        key={page.pageNumber}
        src={page.url}
        alt={`Página ${page.pageNumber}`}
        className="max-h-[calc(100vh-5.5rem)] w-auto max-w-full select-none object-contain"
        fetchPriority="high"
        decoding="async"
        draggable={false}
        referrerPolicy="no-referrer"
        onError={(e) => retryThroughProxy(e.currentTarget)}
      />

      {/* El centro queda libre para mostrar u ocultar los controles también en RTL. */}
      <button
        aria-label="Página siguiente"
        onClick={(e) => {
          e.stopPropagation();
          goNext();
        }}
        className="absolute inset-y-0 right-0 w-[40%] cursor-w-resize"
      />
      <button
        aria-label="Página anterior"
        onClick={(e) => {
          e.stopPropagation();
          goPrev();
        }}
        className="absolute inset-y-0 left-0 w-[40%] cursor-e-resize"
      />

      {atEnd && (
        <div className="absolute bottom-16 z-10 flex flex-col items-center gap-3 rounded-[10px] border border-line bg-[color-mix(in_oklch,var(--bg)_90%,transparent)] px-6 py-5 shadow-2xl ">
          <p className="font-mono text-[11px] font-bold tracking-[0.08em] text-subtle">Fin del capítulo</p>
          <div className="flex gap-2">
            {nextChapter && (
              <EnlaceCapitulo
                href={`/leer/${nextChapter.id}`}
                className="inline-flex min-h-11 items-center rounded-md border border-accent bg-accent px-4 text-[13px] font-bold tracking-[0.08em] text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                ← Capítulo {nextChapter.number}
              </EnlaceCapitulo>
            )}
            <BotonVolver
              href={seriesHref ?? `/serie/${seriesSlug}`}
              className="inline-flex min-h-11 items-center rounded-md border border-line bg-panel px-4 text-[13px] font-bold tracking-[0.08em] text-ink transition hover:border-line-strong hover:bg-[var(--surface-raised)]"
            >
              Volver a la serie
            </BotonVolver>
          </div>
        </div>
      )}

      {currentPage === 1 && prevChapter && (
        <div className="absolute left-3 top-3 z-10">
          <EnlaceCapitulo
            href={`/leer/${prevChapter.id}`}
            className="inline-flex min-h-11 items-center rounded-md border border-line bg-[color-mix(in_oklch,var(--bg)_88%,transparent)] px-3 text-[13px] font-bold text-ink transition-colors hover:border-line-strong hover:bg-panel"
          >
            Capítulo anterior ({prevChapter.number}) →
          </EnlaceCapitulo>
        </div>
      )}
    </div>
  );
}
