"use client";

import { PortadaMovil } from "@/components/fuentes/PortadaMovil";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { VolverFuente } from "@/components/library/VolverFuente";
import { anotarHistorial } from "@/components/library/historial";
import { SaveExternalButton } from "@/components/library/SaveExternalButton";
import { capituloLeido, estiloCapitulo, paginaCapitulo, useProgresoSerie } from "@/components/library/useProgresoSerie";
import { useRefrescoSerie } from "@/components/library/useRefrescoSerie";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { Surface } from "@/components/ui/Surface";
import { BotonDescargaCapitulo } from "@/components/reader/BotonDescargaCapitulo";
import { BotonMigrar } from "@/components/library/BotonMigrar";
import { BotonFlotanteLectura } from "@/components/reader/BotonFlotanteLectura";
import { cargarConCacheAndroid } from "@/lib/androidCache";
import { normalizarClaveRuta, useEstadoFicha, useRestaurarScroll } from "@/lib/navegacionEstado";

interface ExternalSeries {
  id: string;
  title: string;
  description: string | null;
  status: string | null;
  year: number | null;
  is_adult: boolean;
  tags: string[];
  cover_url: string | null;
}

interface ExternalChapter {
  id: string;
  number: string | null;
  title: string | null;
  pages: number;
  lang: string;
  published_at: string;
  external_url: string | null;
  group: string | null;
}

interface ChapterEntry {
  number: string | null;
  chosen: ExternalChapter;
  versions: ExternalChapter[];
}

export default function ExternalSeriePage(props: { params: Promise<{ id: string }> }) {
  const { id } = use(props.params);
  const pathname = usePathname() || `/externo/${id}`;
  const searchParamsStr = useSearchParams().toString();
  const [series, setSeries] = useState<ExternalSeries | null>(null);
  const [chapters, setChapters] = useState<ChapterEntry[]>([]);
  const [openVersions, setOpenVersions] = useState<string | null>(null);
  const [estadoFicha, setEstadoFicha] = useEstadoFicha(`mangadex:${id}`, { orden: "asc", lang: "es" });
  const lang = estadoFicha.lang === "en" ? "en" : "es";
  const orden = estadoFicha.orden === "desc" ? "desc" : "asc";
  const setLang = (l: string) => setEstadoFicha({ lang: l });
  const setOrden = (o: "asc" | "desc") => setEstadoFicha({ orden: o });
  const [loading, setLoading] = useState(true);
  const progreso = useProgresoSerie("mangadex", id);
  const [error, setError] = useState<string | null>(null);
  const claveRuta = useMemo(() => normalizarClaveRuta(pathname, searchParamsStr), [pathname, searchParamsStr]);
  useRestaurarScroll(claveRuta, Boolean(series), true);

  const load = useCallback(async (fresco = false) => {
    if (!fresco) setLoading(true);
    setError(null);
    try {
      const data = await cargarConCacheAndroid<{
        series: ExternalSeries;
        chapters: ChapterEntry[];
      }>(
        `ficha:mangadex:${id}:${lang}`,
        async (signal) => {
          const res = await fetch(
            `/api/externo/series/${id}?lang=${lang}${fresco ? "&fresco=1" : ""}`,
            { cache: fresco ? "no-store" : "default", signal }
          );
          const json = await res.json();
          if (!res.ok) {
            throw new Error(json.error ?? (fresco ? "No se pudo actualizar la serie" : "No se pudo cargar la serie"));
          }
          return json;
        },
        {
          publicCache: true,
          force: fresco,
          freshForMs: 5 * 60 * 1000,
          maxAgeMs: 24 * 60 * 60 * 1000,
          onCached: (guardado) => {
            setSeries(guardado.series);
            setChapters(guardado.chapters);
            setLoading(false);
          },
        }
      );
      setSeries(data.series);
      setChapters(data.chapters);
    } catch (err) {
      if (fresco) throw err;
      setError(err instanceof Error ? err.message : "No se pudo conectar con el catálogo externo");
    } finally {
      setLoading(false);
    }
  }, [id, lang]);
  const refresco = useRefrescoSerie(() => load(true));

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !series) {
    return (
      <p className="py-20 text-center font-mono text-[13px] tracking-[0.08em] text-subtle">
        Cargando serie...
      </p>
    );
  }

  if (error && !series) {
    return (
      <Surface className="p-12 text-center">
        <p className="text-lg font-bold text-ink">{error}</p>
<VolverFuente
          href="/explorar"
          className="mt-4 inline-block font-mono text-[11px] font-bold tracking-[0.06em] text-accent-ink hover:underline"
        >
          ← Volver a explorar
        </VolverFuente>
      </Surface>
    );
  }

  if (!series) return null;

  const readable = orden === "asc" ? chapters : [...chapters].reverse();

  // la misma serie sirve para guardarla y para anotarla en el historial
  const serieGuardable = {
    source: "mangadex" as const,
    external_id: series.id,
    title: series.title,
    cover_url: series.cover_url,
    type: series.is_adult ? "adult" : "normal",
  };

  return (
    <div className="space-y-10" {...refresco.gesto}>
      {refresco.android && (refresco.refrescando || refresco.desplazamiento > 0) && (
        <div className="fixed left-1/2 top-4 z-[80] -translate-x-1/2 rounded-full border border-line bg-panel px-4 py-2 text-sm text-ink shadow-xl" role="status">
          <span className="mr-2 inline-block animate-spin">↻</span>Actualizando capítulos…
        </div>
      )}
      {refresco.aviso && <p className="text-sm text-subtle" role="status">{refresco.aviso}</p>}
<VolverFuente
        href="/explorar"
        className="inline-block font-mono text-[11px] font-bold tracking-[0.06em] text-subtle transition hover:text-accent-ink"
      >
        ← Explorar
      </VolverFuente>

      <div className="flex flex-col gap-8 sm:flex-row">
        <div className="w-44 shrink-0 overflow-hidden rounded-[10px] border border-line bg-[var(--surface-raised)] sm:w-52">
          <div className="aspect-[2/3]">
            {series.cover_url ? (
              <PortadaMovil
                src={series.cover_url}
                alt={series.title}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-5xl text-subtle">📖</div>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h1 className="font-display text-4xl font-bold leading-[0.95] tracking-[-0.04em] text-ink">
              {series.title}
            </h1>
            {series.is_adult && (
              <span className="rounded-full border border-danger px-2 py-0.5 font-mono text-[11px] font-bold tracking-[0.1em] text-danger">
                +18
              </span>
            )}
          </div>

          <p className="mb-3 font-mono text-[11px] tracking-[0.06em] text-subtle">
            Externo · MangaDex
            {series.status ? ` · ${series.status}` : ""}
            {series.year ? ` · ${series.year}` : ""} · {readable.length} capítulo
            {readable.length === 1 ? "" : "s"}
          </p>

          {series.tags.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-1.5">
              {series.tags.slice(0, 12).map((t) => (
                <span
                  key={t}
                  className="rounded-full border border-line bg-[var(--surface-raised)] px-2.5 py-0.5 text-[13px] text-subtle"
                >
                  {t}
                </span>
              ))}
            </div>
          )}

          {series.description && (
            <p className="mb-5 max-w-3xl whitespace-pre-line text-sm leading-6 text-subtle">
              {series.description.slice(0, 600)}
              {series.description.length > 600 ? "..." : ""}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {chapters.length > 0 && (() => {
              const retomable = progreso.ultimoId
                ? chapters.find((e) => String(e.chosen.id) === progreso.ultimoId) ?? chapters[0]
                : chapters[0];
              const pagQuery = paginaCapitulo(progreso, String(retomable.chosen.id));
              return (
                <Link
                  onClick={() =>
                    anotarHistorial({
                      ...serieGuardable,
                      last_chapter_id: String(retomable.chosen.id),
                      last_chapter_name: String(retomable.number ?? retomable.chosen.id),
                    })
                  }
                  href={`/leer-externo/${retomable.chosen.id}${pagQuery ? `?${pagQuery}` : ""}`}
                  className="rounded-md bg-accent px-5 py-2.5 font-mono text-[11px] font-bold tracking-[0.06em] text-[var(--on-accent)] transition hover:opacity-90"
                >
                  {progreso.ultimoId && retomable.chosen.id === progreso.ultimoId
                    ? `Seguir en el ${retomable.number ?? retomable.chosen.id}`
                    : "Empezar a leer"}
                </Link>
              );
            })()}
            <SaveExternalButton serie={serieGuardable} />
            <BotonMigrar fuente="mangadex" externalId={id} titulo={series.title} />
            <div className="flex gap-1 rounded-md border border-line bg-[var(--surface-raised)] p-1">
              {[
                { key: "es", label: "Español" },
                { key: "en", label: "Inglés" },
              ].map((l) => (
                <button
                  key={l.key}
                  onClick={() => setLang(l.key)}
                  className={`rounded-lg px-3 py-1.5 font-mono text-[11px] font-bold tracking-[0.06em] transition ${
                    lang === l.key ? "bg-accent text-[var(--on-accent)]" : "text-subtle hover:text-ink"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold tracking-[-0.03em] text-ink">
            Capítulos
          </h2>
          <div className="flex items-center gap-2">
          {!refresco.android && <button type="button" onClick={refresco.refrescar} disabled={refresco.refrescando}
            className="rounded-md border border-line px-3 py-2 font-mono text-[11px] font-bold text-subtle disabled:opacity-60">
            {refresco.refrescando ? "Actualizando…" : "↻ Actualizar"}
          </button>}
          {chapters.length > 1 && (
            <button
              onClick={() => setOrden(orden === "asc" ? "desc" : "asc")}
              className="rounded-md border border-line px-3 py-2 font-mono text-[11px] font-bold tracking-[0.06em] text-subtle transition hover:border-line-strong hover:text-ink"
            >
              {orden === "asc" ? "Del 1 al último ↑" : "Del último al 1 ↓"}
            </button>
          )}
          </div>
        </div>
        {chapters.length === 0 ? (
          <Surface className="p-10 text-center text-sm text-subtle">
            No hay capítulos en este idioma. Probá cambiando el idioma arriba.
          </Surface>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-[10px] border border-line">
            {readable.map((entry) => {
              const c = entry.chosen;
              const key = entry.number ?? c.id;
              const label = `Capítulo ${entry.number ?? "?"}${c.title ? `: ${c.title}` : ""}`;
              const isOpen = openVersions === key;

              return (
                <li key={key}>
                  <div
                    className={`flex items-center gap-3 px-5 py-3.5 transition hover:bg-[var(--surface-raised)] ${estiloCapitulo(
                      c.id === progreso.ultimoId,
                      capituloLeido(progreso, String(c.id), entry.number)
                    )}`}
                  >
                    <Link
                      onClick={() =>
                        anotarHistorial({
                          ...serieGuardable,
                          last_chapter_id: String(c.id),
                          last_chapter_name: String(entry.number ?? c.id),
                        })
                      }
                      href={`/leer-externo/${c.id}${paginaCapitulo(progreso, String(c.id)) ? `?${paginaCapitulo(progreso, String(c.id))}` : ""}`}
                      className="min-w-0 flex-1"
                    >
                      <p className="truncate text-sm font-semibold text-ink">
                        {label}
                        {c.id === progreso.ultimoId && (
                          <span className="ml-2 font-mono text-[11px] tracking-[0.1em] text-accent-ink">
                            vas por acá
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] tracking-[0.06em] text-subtle">
                        {c.group ?? "Grupo desconocido"} · {c.pages} págs.
                      </p>
                    </Link>

                    {entry.versions.length > 1 && (
                      <button
                        onClick={() => setOpenVersions(isOpen ? null : key)}
                        className="shrink-0 rounded-lg border border-line px-2.5 py-1 font-mono text-[11px] tracking-[0.1em] text-subtle transition hover:border-line-strong hover:text-ink"
                      >
                        {entry.versions.length} versiones {isOpen ? "▲" : "▼"}
                      </button>
                    )}

                    <BotonDescargaCapitulo
                      fuente="MangaDex"
                      serieNombre={series.title}
                      capituloNombre={label}
                      obtenerPaginas={async () => {
                        const res = await fetch(`/api/externo/capitulos/${c.id}`);
                        if (!res.ok) throw new Error("No se pudieron cargar las páginas");
                        const data = await res.json();
                        return (data.pages || []).map((p: { url: string }) => p.url);
                      }}
                    />

                    <Link
                      onClick={() =>
                        anotarHistorial({
                          ...serieGuardable,
                          last_chapter_id: String(c.id),
                          last_chapter_name: String(entry.number ?? c.id),
                        })
                      }
                      href={`/leer-externo/${c.id}${paginaCapitulo(progreso, String(c.id)) ? `?${paginaCapitulo(progreso, String(c.id))}` : ""}`}
                      className="shrink-0 font-mono text-[11px] tracking-[0.1em] text-accent-ink"
                    >
                      Leer →
                    </Link>
                  </div>

                  {isOpen && (
                    <ul className="border-t border-line bg-[var(--surface-raised)]">
                      {entry.versions.map((v) => (
                        <li key={v.id}>
                          <Link
                            onClick={() =>
                              anotarHistorial({
                                ...serieGuardable,
                                last_chapter_id: String(v.id),
                                last_chapter_name: String(entry.number ?? v.id),
                              })
                            }
                            href={`/leer-externo/${v.id}${paginaCapitulo(progreso, String(v.id)) ? `?${paginaCapitulo(progreso, String(v.id))}` : ""}`}
                            className="flex items-center gap-3 px-8 py-2.5 transition hover:bg-[color-mix(in_oklch,var(--accent)_10%,transparent)]"
                          >
                            <span className="min-w-0 flex-1 truncate font-mono text-[11px] tracking-[0.1em] text-subtle">
                              {v.group ?? "Grupo desconocido"} · {v.pages} págs.
                            </span>
                            {v.id === c.id && (
                              <span className="shrink-0 font-mono text-[11px] tracking-[0.1em] text-accent-ink">
                                Predeterminada
                              </span>
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="border-t border-line pt-6 text-center font-mono text-[11px] tracking-[0.06em] text-subtle">
        Serie y capítulos alojados en MangaDex · traducciones de sus grupos de scanlation
      </p>

      {series && (
        <BotonFlotanteLectura
          source="mangadex"
          externalId={id}
          title={series.title}
          coverUrl={series.cover_url}
          type={series.is_adult ? "adult" : "normal"}
          capitulos={chapters.map((e) => ({
            id: e.chosen.id,
            name: e.number,
            number: e.number,
          }))}
          cargando={loading && !series}
        />
      )}
    </div>
  );
}
