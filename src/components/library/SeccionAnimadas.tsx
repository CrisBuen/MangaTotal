"use client";

import { PortadaMovil } from "@/components/fuentes/PortadaMovil";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { cargarConCacheAndroid } from "@/lib/androidCache";
import { EstadoActualizacion, useActualizaciones } from "./ActualizacionesBiblioteca";

interface Entrada {
  anilist_id: number;
  title: string;
  cover_url: string | null;
  total_episodes: number | null;
  status: string;
  episodes_watched: number;
  score: number | null;
}

interface Novedad {
  emitidos: number | null;
  total: number | null;
  sinVer: number;
  enEmision: boolean;
}

const ESTADOS: { key: string; label: string }[] = [
  { key: "watching", label: "Viendo" },
  { key: "planned", label: "Pendientes" },
  { key: "completed", label: "Terminadas" },
  { key: "dropped", label: "Abandonadas" },
];

/**
 * AniList conserva el seguimiento informativo que ya existía.
 * La reproducción desde fuentes externas vive en Anime animado, aparte.
 */
export function SeccionAnimadas({ busqueda }: { busqueda: string }) {
  const [entradas, setEntradas] = useState<Entrada[] | null>(null);
  const { trabajos, iniciar, usuario } = useActualizaciones();
  const novedades: Record<string, Novedad> = trabajos.animelist?.resultados["anilist-lista"]?.anilist ?? {};
  const [estado, setEstado] = useState<string | null>(null);
  const revisando = trabajos.animelist?.estado === "activo";

  const cargar = useCallback(async () => {
    try {
      const data = await cargarConCacheAndroid<Entrada[]>(
        "biblioteca:animelist",
        async (signal) => {
          const r = await fetch("/api/anime/lista", { signal });
          if (!r.ok) throw new Error("animelist");
          return r.json();
        },
        { privateData: true, onCached: setEntradas }
      );
      setEntradas(data);
    } catch {
      setEntradas([]);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function actualizarTodo() {
    if (revisando) return;
    iniciar("animelist", [{ source: "anilist", external_id: "lista", slug: null, type: null, last_chapter_name: null }]);
  }

  if (entradas === null) {
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="aspect-[2/3] w-full" />
        ))}
      </div>
    );
  }

  if (entradas.length === 0) {
    return (
      <EmptyState
        title="Todavía no tenés entradas en AniList"
        description="Desde una ficha de AniList podés agregarla para llevar la cuenta de episodios."
        action={
          <Link
            href="/anime"
            className="inline-flex min-h-11 items-center rounded-md border border-accent bg-accent px-5 font-mono text-[11px] font-bold tracking-[0.06em] text-[var(--on-accent)]"
          >
            Ir a AniList
          </Link>
        }
      />
    );
  }

  const texto = busqueda.trim().toLowerCase();
  const visibles = entradas
    .filter((e) => (estado ? e.status === estado : true))
    .filter((e) => (texto ? e.title.toLowerCase().includes(texto) : true))
    // adelante las que tienen episodios sin ver
    .sort((a, b) => (novedades[b.anilist_id]?.sinVer ?? 0) - (novedades[a.anilist_id]?.sinVer ?? 0));

  const continuando = visibles.filter(
    (e) => e.status === "watching" && e.episodes_watched > 0
  );

  return (
    <div className="space-y-12">
      <section className="flex flex-col gap-4 rounded-[10px] border border-line bg-panel p-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 gap-1 overflow-x-auto">
          <button
            onClick={() => setEstado(null)}
            className={`min-h-11 shrink-0 rounded-md px-4 text-[11px] font-bold tracking-[0.06em] transition ${
              estado === null
                ? "bg-[var(--accent-soft)] text-accent-ink ring-1 ring-accent"
                : "text-subtle hover:bg-[var(--surface-raised)] hover:text-ink"
            }`}
          >
            Todas
          </button>
          {ESTADOS.map((s) => (
            <button
              key={s.key}
              onClick={() => setEstado(estado === s.key ? null : s.key)}
              className={`min-h-11 shrink-0 rounded-md px-4 text-[11px] font-bold tracking-[0.06em] transition ${
                estado === s.key
                  ? "bg-[var(--accent-soft)] text-accent-ink ring-1 ring-accent"
                  : "text-subtle hover:bg-[var(--surface-raised)] hover:text-ink"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button
          onClick={actualizarTodo}
          disabled={revisando || !usuario}
          title="Revisa si salieron episodios nuevos de lo que seguís"
          className="inline-flex shrink-0 items-center gap-2 rounded-md border border-line px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.06em] text-subtle transition hover:border-line-strong hover:text-ink disabled:opacity-60 sm:ml-auto"
        >
          <svg
            viewBox="0 0 24 24"
            className={`h-3.5 w-3.5 fill-current ${revisando ? "animate-spin" : ""}`}
            aria-hidden="true"
          >
            <path d="M12 5V2L8 6l4 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" />
          </svg>
          {revisando ? "Revisando" : "Actualizar todo"}
        </button>
      </section>

      <EstadoActualizacion tipo="animelist" />

      {continuando.length > 0 && (
        <section>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <h2 className="min-w-0 font-display text-3xl font-bold leading-none text-ink sm:text-4xl">
              Continuar viendo
            </h2>
            <span className="font-mono text-[11px] font-bold tracking-[0.08em] text-subtle">
              Tu progreso
            </span>
          </div>
          <div className="flex min-w-0 gap-5 overflow-x-auto rounded-[10px] border border-line bg-panel p-5">
            {continuando.map((e) => (
              <Tarjeta key={e.anilist_id} entrada={e} novedad={novedades[e.anilist_id]} ancho />
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <h2 className="min-w-0 font-display text-3xl font-bold leading-none text-ink sm:text-4xl">
            AniList
          </h2>
          <span className="font-mono text-[11px] font-bold tracking-[0.08em] text-subtle">
            AniList
          </span>
        </div>
        {visibles.length === 0 ? (
          <EmptyState title="Sin resultados" description="Probá con otro nombre o cambiá el estado." />
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {visibles.map((e) => (
              <Tarjeta key={e.anilist_id} entrada={e} novedad={novedades[e.anilist_id]} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Tarjeta({
  entrada,
  novedad,
  ancho = false,
}: {
  entrada: Entrada;
  novedad?: Novedad;
  ancho?: boolean;
}) {
  const total = novedad?.total ?? entrada.total_episodes;
  const sinVer = novedad?.sinVer ?? 0;

  return (
    <Link
      href={`/anime/${entrada.anilist_id}`}
      className={`group block rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
        ancho ? "w-40 shrink-0" : ""
      }`}
    >
      <div className="relative aspect-[2/3] overflow-hidden rounded-[10px] bg-[var(--surface-raised)] border border-line transition-colors group-hover:border-line-strong">
        {entrada.cover_url && (
          <PortadaMovil
            src={entrada.cover_url}
            alt={entrada.title}
            className="h-full w-full object-cover"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        )}
        {sinVer > 0 && (
          <span className="absolute right-3 top-3 rounded-full bg-accent px-2 py-1 font-mono text-[11px] font-bold tracking-[0.1em] text-[var(--on-accent)]">
            +{sinVer}
          </span>
        )}
        {novedad?.enEmision && (
          <span className="absolute left-3 top-3 rounded-full bg-[color-mix(in_oklch,var(--bg)_86%,transparent)] px-2 py-1 font-mono text-[11px] font-bold tracking-[0.1em] text-accent-ink ">
            En emisión
          </span>
        )}
      </div>
      <div className="px-1 pt-4">
        <h3 className="line-clamp-2 text-base font-semibold leading-[1.25] text-ink transition-colors group-hover:text-accent-ink">
          {entrada.title}
        </h3>
        <p className="mt-1 font-mono text-[13px] text-faint">
          Ep. {entrada.episodes_watched}
          {total ? ` de ${total}` : ""}
        </p>
      </div>
    </Link>
  );
}
