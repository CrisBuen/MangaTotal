import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isAndroidApp } from "@/lib/appVersion";
import { ajustesMovil, conexionMovil, paginasPorDelante } from "@/lib/rendimientoAndroid";
import { cargarImagenNativa, debeUsarPuenteNativo, esImagenNativaSoportada, extraerUrlSubyacente } from "@/lib/imagenFuenteNativa";
import { HOST_PORTADAS_OLYMPUS } from "@/lib/portadasOlympus";
import type { ReaderPage } from "./types";

const sinEventos = () => () => {};
const servidor = () => false;

function useMargenMovil(pagina: number) {
  const android = useSyncExternalStore(sinEventos, isAndroidApp, servidor);
  const [margen, setMargen] = useState(0);
  const anterior = useRef({ pagina, momento: 0 });
  useEffect(() => {
    if (!isAndroidApp()) return;
    const ahora = Date.now();
    const rapido = pagina === anterior.current.pagina + 1 && ahora - anterior.current.momento < 2500;
    anterior.current = { pagina, momento: ahora };
    const actualizar = () => setMargen(paginasPorDelante(rapido));
    actualizar();
    const conexion = conexionMovil();
    conexion?.addEventListener?.("change", actualizar);
    document.addEventListener("visibilitychange", actualizar);
    window.addEventListener("offline", actualizar);
    window.addEventListener("online", actualizar);
    return () => {
      conexion?.removeEventListener?.("change", actualizar);
      document.removeEventListener("visibilitychange", actualizar);
      window.removeEventListener("offline", actualizar);
      window.removeEventListener("online", actualizar);
    };
  }, [pagina]);
  return android ? margen : null;
}

export function anticiparImagen(src: string, signal: AbortSignal) {
  if (signal.aborted || !paginasPorDelante(false)) return;
  const directa = extraerUrlSubyacente(src);
  if (debeUsarPuenteNativo(src)) {
    void cargarImagenNativa(directa, { prioridad: 0, signal }).catch(() => {});
    return;
  }
  if (!directa.startsWith("https://") || directa !== src) return;
  let url: URL;
  try { url = new URL(directa); } catch { return; }
  if (url.origin === location.origin || url.username || url.password || url.port) return;
  if (!esImagenNativaSoportada(directa) && url.hostname !== HOST_PORTADAS_OLYMPUS && url.hostname !== "img2.1ikvisim.site") return;
  const img = new Image();
  img.fetchPriority = "low";
  img.referrerPolicy = "no-referrer";
  img.decoding = "async";
  const soltar = () => img.removeAttribute("src");
  signal.addEventListener("abort", soltar, { once: true });
  img.onload = img.onerror = () => signal.removeEventListener("abort", soltar);
  img.src = directa;
}

export function useSiguienteMovil(pagina: number, total: number, clave: string,
  preparar?: (signal: AbortSignal) => Promise<string | undefined>) {
  const carga = useRef(preparar);
  carga.current = preparar;
  const cerca = Boolean(preparar && total && pagina / total >= 0.85);
  useEffect(() => {
    if (!cerca || !isAndroidApp() || !ajustesMovil().siguiente || !paginasPorDelante(false)) return;
    const control = new AbortController();
    const cancelar = () => control.abort();
    const timer = setTimeout(async () => {
      if (control.signal.aborted || !paginasPorDelante(false)) return;
      try {
        const url = await carga.current?.(control.signal);
        if (url) anticiparImagen(url, control.signal);
      } catch { /* Entrar al capítulo conserva la carga y los errores habituales. */ }
    }, 700);
    const conexion = conexionMovil();
    const revisar = () => { if (!paginasPorDelante(false)) cancelar(); };
    conexion?.addEventListener?.("change", revisar);
    window.addEventListener("offline", cancelar);
    document.addEventListener("visibilitychange", cancelar);
    return () => {
      clearTimeout(timer);
      cancelar();
      conexion?.removeEventListener?.("change", revisar);
      window.removeEventListener("offline", cancelar);
      document.removeEventListener("visibilitychange", cancelar);
    };
  }, [cerca, clave]);
}

export function usePrecargaDirecta(pages: ReaderPage[], pagina: number) {
  const margen = useMargenMovil(pagina);
  const activas = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const cola = activas.current;
    return () => {
      cola.forEach(control => control.abort());
      cola.clear();
    };
  }, []);
  useEffect(() => {
    if (margen === null) return;
    const cola = activas.current;
    const siguientes = new Set(pages.slice(pagina, pagina + margen).map(p => p.url));
    cola.forEach((control, url) => {
      if (!siguientes.has(url)) {
        if (url !== pages[pagina - 1]?.url) control.abort();
        cola.delete(url);
      }
    });
    for (const url of siguientes) {
      if (cola.has(url)) continue;
      const control = new AbortController();
      cola.set(url, control);
      anticiparImagen(url, control.signal);
    }
  }, [pages, pagina, margen]);
  return margen;
}
