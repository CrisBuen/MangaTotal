"use client";

import { useCallback, useEffect, useRef } from "react";
import { useExperience } from "@/components/experience/ExperienceShell";
import { isAndroidApp, androidAppVariant } from "@/lib/appVersion";
import { leerCacheAndroid, guardarCacheAndroid } from "@/lib/androidCache";

// Solo la ficha y el listado de episodios. El progreso, el acceso +18 y los
// enlaces temporales de reproducción necesitan su propia comprobación.
export function useFichaMovil() {
  const { user, animeEnabled } = useExperience();
  const cuenta = user?.nickname ?? "";
  const pendiente = useRef<AbortController | null>(null);
  useEffect(() => () => pendiente.current?.abort(), []);
  return useCallback(async <T extends { genres?: string[]; episodes?: unknown[]; series?: unknown[] }>(url: string, externa?: AbortSignal) => {
    // Descubrir ya controla varios carruseles en paralelo, cada uno con su plazo.
    if (!externa) {
      pendiente.current?.abort();
      pendiente.current = new AbortController();
    }
    const signal = externa ?? pendiente.current!.signal;
    const guardar = isAndroidApp() && animeEnabled && Boolean(cuenta);
    const clave = JSON.stringify(["ficha-anime", androidAppVariant(), cuenta, url]);
    if (guardar) {
      const copia = await leerCacheAndroid<T>(clave, { privateData: true, maxAgeMs: 5 * 60000 });
      if (signal.aborted) throw new DOMException("Carga cancelada", "AbortError");
      if (copia) return copia.value;
    }
    const res = await fetch(url, { cache: "no-store", signal });
    const datos = await res.json();
    if (signal.aborted) throw new DOMException("Carga cancelada", "AbortError");
    if (!res.ok) throw new Error(datos?.error ?? "No se pudo cargar la serie");
    if (guardar && (Array.isArray(datos?.episodes) || Array.isArray(datos?.series)) &&
        !datos.genres?.some((g: string) => /hentai/i.test(g))) {
      void guardarCacheAndroid(clave, datos, { privateData: true });
    }
    return datos as T;
  }, [cuenta, animeEnabled]);
}
