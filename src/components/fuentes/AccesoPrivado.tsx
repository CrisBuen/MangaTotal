"use client";

import { useExperience } from "@/components/experience/ExperienceShell";
import { isPlayStoreApp } from "@/lib/appVersion";

export function AccesoPrivado({ fila = false }: { fila?: boolean }) {
  const nombre = useExperience().user?.fuentePrivada;
  if (!nombre || isPlayStoreApp()) return null;
  // Navegación completa para comprobar la sesión sin precargar la página privada.
  return (
    <a href="/lectura-privada" className={fila
      ? "flex min-h-20 items-center gap-4 px-5 py-4 hover:bg-[var(--surface-raised)]"
      : "inline-flex min-h-9 items-center gap-2 rounded-md border border-line-strong px-3 text-[13px] text-subtle hover:text-ink"}>
      <span className={fila ? "grid h-11 w-11 place-items-center rounded-lg bg-[var(--accent-soft)] text-accent-ink" : "text-accent-ink"}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="5" y="10" width="14" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
        </svg>
      </span>
      <span className={fila ? "flex-1 font-semibold text-ink" : ""}>{nombre} (+18)</span>
      {fila && <span className="text-sm text-accent-ink">Abrir ›</span>}
    </a>
  );
}
