"use client";

import { useEffect, useState } from "react";
import { buscarHistorialLocal } from "@/components/library/historial";
import { leerPosicionLector } from "@/lib/navegacionEstado";

export interface ProgresoSerie {
  /** Identificador del último capítulo abierto, tal como lo guarda la fuente. */
  ultimoId: string | null;
  /** Nombre del capítulo tal como lo reporta la fuente (ej. "20", "Capítulo 20", "Capítulo Completo"). */
  ultimoNombre: string | null;
  /** Su número, para poder marcar como leídos los anteriores. */
  ultimoNumero: number | null;
  /** Página por la que iba dentro de ese capítulo. */
  ultimaPagina: number | null;
  guardada: boolean;
  paginas: Record<string, number>;
  readThroughNumber: number | null;
}

const VACIO: ProgresoSerie = {
  ultimoId: null,
  ultimoNombre: null,
  ultimoNumero: null,
  ultimaPagina: null,
  guardada: false,
  paginas: {},
  readThroughNumber: null,
};

/** El sufijo para retomar en la página exacta, si hay que retomar. */
export function sufijoPagina(progreso: ProgresoSerie, esActual: boolean): string {
  if (!esActual || !progreso.ultimaPagina || progreso.ultimaPagina <= 1) return "";
  return `page=${progreso.ultimaPagina}`;
}

export function paginaCapitulo(progreso: ProgresoSerie, chapterId: string): string {
  const pagina = progreso.paginas[chapterId] ?? (chapterId === progreso.ultimoId ? progreso.ultimaPagina : null);
  return pagina && pagina > 1 ? `page=${pagina}` : "";
}

export function capituloLeido(progreso: ProgresoSerie, chapterId: string, numero: string | number | null): boolean {
  if (progreso.paginas[chapterId] !== undefined) return true;
  const valor = Number(numero);
  return progreso.readThroughNumber !== null && Number.isFinite(valor) && valor <= progreso.readThroughNumber;
}

/**
 * Por dónde va el usuario en una serie externa que tiene guardada o en el historial local.
 *
 * El capítulo actual y el historial de capítulos abiertos se consultan por
 * separado. La cota anterior conserva el aspecto de lecturas ya existentes.
 */
export function useProgresoSerie(source: string, externalId: string): ProgresoSerie {
  const [progreso, setProgreso] = useState<ProgresoSerie>(VACIO);

  useEffect(() => {
    if (!externalId) return;
    let cancelado = false;

    const posicionReciente = () => {
      const pos =
        typeof leerPosicionLector === "function"
          ? leerPosicionLector(`prog:${source}:${externalId}`)
          : null;
      return pos && Date.now() - pos.updatedAt < 60_000 ? pos : null;
    };

    const aplicarLocal = () => {
      const local = buscarHistorialLocal(source, externalId);
      const pos = posicionReciente();
      if (!local && !pos) {
        setProgreso(VACIO);
        return;
      }
      const idLocal = pos?.chapterId ?? local?.last_chapter_id ?? null;
      const pagLocal = pos?.page ?? local?.last_page_number ?? null;
      const numero = Number(local?.last_chapter_name ?? idLocal);
      const paginas = { ...(local?.paginas ?? {}) };
      if (idLocal && pagLocal) paginas[idLocal] = pagLocal;

      setProgreso({
        ultimoId: idLocal,
        ultimoNombre: local?.last_chapter_name ?? idLocal ?? null,
        ultimoNumero: Number.isFinite(numero) ? numero : null,
        ultimaPagina: pagLocal,
        guardada: false,
        paginas,
        readThroughNumber: local?.read_through_number !== undefined ? local.read_through_number : Number.isFinite(numero) ? numero : null,
      });
    };

    aplicarLocal();

    const cargar = async () => {
      const res = await fetch(`/api/externo/progreso?source=${encodeURIComponent(source)}&id=${encodeURIComponent(externalId)}`, {
        cache: "no-store",
      }).catch(() => null);
      if (cancelado) return;
      if (!res?.ok) {
        aplicarLocal();
        return;
      }

      const serie: {
        last_chapter_id: string | null;
        last_chapter_name: string | null;
        last_page_number: number | null;
        read_through_number: number | null;
        chapters: { id: string; page: number }[];
      } | null = await res.json().catch(() => null);
      if (cancelado) return;
      if (!serie) {
        aplicarLocal();
        return;
      }

      const local = buscarHistorialLocal(source, externalId);
      const pos = posicionReciente();
      const usarPosReciente = Boolean(pos?.chapterId);
      const ultimoId =
        (usarPosReciente ? pos?.chapterId : null) ??
        serie.last_chapter_id ??
        local?.last_chapter_id ??
        null;
      const ultimaPagina =
        (usarPosReciente ? pos?.page : null) ??
        serie.last_page_number ??
        local?.last_page_number ??
        null;
      const paginasMerged: Record<string, number> = {
        ...(local?.paginas ?? {}),
        ...Object.fromEntries((serie.chapters ?? []).map((c) => [c.id, c.page])),
      };
      if (pos?.chapterId && pos.page) {
        paginasMerged[pos.chapterId] = pos.page;
      }
      const numero = Number(serie.last_chapter_name ?? serie.last_chapter_id);
      setProgreso({
        ultimoId,
        ultimoNombre: serie.last_chapter_name ?? local?.last_chapter_name ?? null,
        ultimoNumero: Number.isFinite(numero) ? numero : null,
        ultimaPagina,
        guardada: true,
        paginas: paginasMerged,
        readThroughNumber: serie.read_through_number,
      });
    };

    void cargar();
    // App Router puede conservar la ficha al abrir el lector y volver. En ese
    // caso el efecto no se monta de nuevo, así que se refresca al recuperar la
    // ventana para mostrar «vas por acá» sin obligar a recargar toda la app.
    window.addEventListener("focus", cargar);
    window.addEventListener("pageshow", cargar);
    window.addEventListener("popstate", cargar);

    return () => {
      cancelado = true;
      window.removeEventListener("focus", cargar);
      window.removeEventListener("pageshow", cargar);
      window.removeEventListener("popstate", cargar);
    };
  }, [source, externalId]);

  return progreso;
}

/** Clases para pintar un capítulo según si ya se leyó o es el actual. */
export function estiloCapitulo(esActual: boolean, esLeido: boolean): string {
  // La última lectura también cuenta como leída. Su marcador tiene prioridad.
  return esActual ? "cap-actual" : esLeido ? "cap-leido" : "";
}
