"use client";

import { PortadaMovil } from "@/components/fuentes/PortadaMovil";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Surface } from "@/components/ui/Surface";
import { cargarConCacheAndroid } from "@/lib/androidCache";
import {
  escribirUrlHistorial,
  fueEscritaPorNosotros,
  guardarEstadoFuente,
  guardarScrollRuta,
  guardarUltimaFuente,
  guardarUltimoExplorar,
  marcarScrollArriba,
  normalizarClaveRuta,
  useRestaurarScroll,
} from "@/lib/navegacionEstado";
import { GENEROS_TIOANIME, type SerieTioanime } from "@/lib/tioanime";

const TIPOS = [
  ["0", "Serie TV"],
  ["1", "Película"],
  ["2", "OVA"],
  ["3", "Especial"],
] as const;
const ESTADOS = [
  ["", "Todos"],
  ["1", "En emisión"],
  ["2", "Finalizado"],
  ["3", "Próximamente"],
] as const;
const ANIO_ACTUAL = new Date().getFullYear();
const ANIOS = Array.from({ length: ANIO_ACTUAL - 1949 }, (_, indice) => ANIO_ACTUAL - indice);

interface CatalogResponse {
  series: SerieTioanime[];
  page: number;
  lastPage: number;
  total: number | null;
  error?: string;
}

function alternar(lista: string[], valor: string): string[] {
  return lista.includes(valor) ? lista.filter((item) => item !== valor) : [...lista, valor];
}

function leerEstadoTioanime(getParam: (key: string) => string | null) {
  const rawPage = Number(getParam("anime_page") ?? getParam("page") ?? "1");
  const typeRaw = getParam("type") ?? "";
  const genreRaw = getParam("genre") ?? "";
  return {
    search: getParam("q") ?? "",
    sort: getParam("sort") ?? "recent",
    types: typeRaw ? typeRaw.split(",").filter(Boolean) : [],
    genres: genreRaw ? genreRaw.split(",").filter(Boolean) : [],
    status: getParam("status") ?? "",
    yearFrom: getParam("year_from") ?? "",
    yearTo: getParam("year_to") ?? "",
    page: Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1,
  };
}

function construirUrlTioanime(
  pathname: string,
  baseSearch: string,
  estado: {
    search: string;
    sort: string;
    types: string[];
    genres: string[];
    status: string;
    yearFrom: string;
    yearTo: string;
    page: number;
  }
): string {
  const sp = new URLSearchParams(baseSearch);
  sp.set("seccion", "animada");
  sp.set("anime_fuente", "tioanime");
  sp.set("vista", "catalogo");
  sp.delete("page");

  const entradas: [string, string][] = [
    ["genre", estado.genres.join(",")],
    ["type", estado.types.join(",")],
    ["q", estado.search.trim() ? estado.search : ""],
    ["sort", estado.sort && estado.sort !== "recent" ? estado.sort : ""],
    ["status", estado.status],
    ["year_from", estado.yearFrom],
    ["year_to", estado.yearTo],
    ["anime_page", estado.page > 1 ? String(estado.page) : ""],
  ];
  for (const [k, v] of entradas) {
    if (v) sp.set(k, v);
    else sp.delete(k);
  }
  const qs = sp.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function TioanimeCatalog({ initial = {} }: { initial?: Record<string, string> }) {
  const pathname = usePathname() || "/explorar";
  const searchParams = useSearchParams();
  const searchParamsStr = searchParams.toString();

  const estadoInicial = useMemo(
    () => leerEstadoTioanime((key) => initial[key] ?? null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [series, setSeries] = useState<SerieTioanime[] | null>(null);
  const [search, setSearch] = useState(estadoInicial.search);
  const [sort, setSort] = useState(estadoInicial.sort);
  const [types, setTypes] = useState<string[]>(estadoInicial.types);
  const [genres, setGenres] = useState<string[]>(estadoInicial.genres);
  const [status, setStatus] = useState(estadoInicial.status);
  const [yearFrom, setYearFrom] = useState(estadoInicial.yearFrom);
  const [yearTo, setYearTo] = useState(estadoInicial.yearTo);
  const [showFilters, setShowFilters] = useState(
    Boolean(estadoInicial.genres.length || estadoInicial.status || estadoInicial.types.length || estadoInicial.yearFrom || estadoInicial.yearTo)
  );
  const [page, setPage] = useState(estadoInicial.page);
  const [lastPage, setLastPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [claveCargada, setClaveCargada] = useState("");
  const [guardadas, setGuardadas] = useState<{ slug?: string | null; external_id: string; title?: string }[]>([]);
  const reloadBiblioteca = useCallback(() => {
    let vigente = true;
    fetch("/api/anime/externo/biblioteca", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (vigente && Array.isArray(data)) {
          setGuardadas(data.filter((e: any) => e.source === "tioanime"));
        }
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, []);

  useEffect(() => {
    const cancelar = reloadBiblioteca();
    window.addEventListener("focus", reloadBiblioteca);
    window.addEventListener("pageshow", reloadBiblioteca);
    return () => {
      cancelar();
      window.removeEventListener("focus", reloadBiblioteca);
      window.removeEventListener("pageshow", reloadBiblioteca);
    };
  }, [reloadBiblioteca]);

  const fresh = useRef(false);
  const requestId = useRef(0);
  const modoUrlRef = useRef<"skip" | "push" | "replace">("skip");

  const activeFilters = types.length + genres.length + Number(Boolean(status)) +
    Number(Boolean(yearFrom || yearTo));

  const estadoActual = useMemo(
    () => ({ search, sort, types, genres, status, yearFrom, yearTo, page }),
    [search, sort, types, genres, status, yearFrom, yearTo, page]
  );

  const claveConsultaActual = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), sort });
    if (search.trim()) params.set("q", search.trim());
    for (const type of types) params.append("type", type);
    for (const genre of genres) params.append("genre", genre);
    if (status) params.set("status", status);
    if (yearFrom || yearTo) {
      const desde = Number(yearFrom || 1950);
      const hasta = Number(yearTo || ANIO_ACTUAL);
      params.set("year_from", String(Math.min(desde, hasta)));
      params.set("year_to", String(Math.max(desde, hasta)));
    }
    return params.toString();
  }, [genres, page, search, sort, status, types, yearFrom, yearTo]);

  const claveRutaActual = useMemo(() => {
    const url = construirUrlTioanime(pathname, searchParamsStr, estadoActual);
    const idx = url.indexOf("?");
    return normalizarClaveRuta(pathname, idx >= 0 ? url.slice(idx + 1) : "");
  }, [pathname, searchParamsStr, estadoActual]);

  useRestaurarScroll(
    claveRutaActual,
    series !== null && series.length > 0 && claveCargada === claveConsultaActual,
    true
  );

  const load = useCallback(async () => {
    const id = ++requestId.current;
    const params = new URLSearchParams(claveConsultaActual);
    if (fresh.current) params.set("fresh", "1");

    setError(null);
    if (!fresh.current) setSeries(null);
    try {
      const forzar = fresh.current;
      const data = await cargarConCacheAndroid<CatalogResponse>(
        `explorar:tioanime:${claveConsultaActual}`,
        async (signal) => {
          const res = await fetch(`/api/anime/tioanime?${params}`, { signal });
          const respuesta = (await res.json()) as CatalogResponse;
          if (!res.ok) throw new Error(respuesta.error ?? "TioAnime no respondió");
          return respuesta;
        },
        {
          force: forzar,
          freshForMs: 15 * 60 * 1000,
          onCached: (guardado) => {
            if (id !== requestId.current) return;
            setSeries(guardado.series);
            setLastPage(guardado.lastPage);
            setClaveCargada(claveConsultaActual);
          },
        }
      );
      if (id !== requestId.current) return;
      setSeries(data.series);
      if (data.page > 0 && data.page !== page) setPage(data.page);
      setLastPage(data.lastPage);
      setClaveCargada(claveConsultaActual);
    } catch (err) {
      if (id !== requestId.current) return;
      setSeries([]);
      setClaveCargada(claveConsultaActual);
      setError(err instanceof Error ? err.message : "No se pudo cargar TioAnime");
    } finally {
      if (id === requestId.current) { fresh.current = false; setRefreshing(false); }
    }
  }, [claveConsultaActual, page, reload]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 350 : 0);
    return () => { clearTimeout(timer); requestId.current++; };
  }, [load, search]);

  const aplicarParams = useCallback((sp: URLSearchParams, limpiarLista: boolean) => {
    if (sp.get("seccion") !== "animada" || sp.get("vista") !== "catalogo") return;
    const f = sp.get("anime_fuente");
    if (f && f !== "tioanime") return;
    const next = leerEstadoTioanime((k) => sp.get(k));
    modoUrlRef.current = "skip";
    if (limpiarLista) setSeries(null);
    setSearch(next.search);
    setSort(next.sort);
    setTypes(next.types);
    setGenres(next.genres);
    setStatus(next.status);
    setYearFrom(next.yearFrom);
    setYearTo(next.yearTo);
    if (next.genres.length || next.status || next.types.length || next.yearFrom || next.yearTo) {
      setShowFilters(true);
    }
    setPage(next.page);
  }, []);

  useEffect(() => {
    if (fueEscritaPorNosotros(pathname, searchParamsStr)) return;
    aplicarParams(new URLSearchParams(searchParamsStr), false);
  }, [pathname, searchParamsStr, aplicarParams]);

  useEffect(() => {
    const onPopState = () => {
      aplicarParams(new URLSearchParams(window.location.search), true);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [aplicarParams]);

  useEffect(() => {
    const currentUrl = new URL(location.href);
    if (currentUrl.searchParams.get("vista") !== "catalogo") return;
    const urlRelativa = construirUrlTioanime(pathname, currentUrl.search, estadoActual);
    const claveDestino = normalizarClaveRuta(
      pathname,
      urlRelativa.includes("?") ? urlRelativa.slice(urlRelativa.indexOf("?") + 1) : ""
    );
    const claveVentana = normalizarClaveRuta(window.location.pathname, window.location.search);

    guardarUltimaFuente("anime", "tioanime");
    guardarEstadoFuente("anime", "tioanime", urlRelativa);
    guardarUltimoExplorar("anime", urlRelativa);

    const modo = modoUrlRef.current;
    modoUrlRef.current = "skip";
    if (modo !== "skip" && claveDestino !== claveVentana) {
      escribirUrlHistorial(urlRelativa, modo);
    }
  }, [pathname, estadoActual]);

  const prepararNavegacionPaso = useCallback(
    (siguienteEstado: typeof estadoActual, modo: "push" | "replace") => {
      guardarScrollRuta(claveRutaActual, window.scrollY);
      const urlDestino = construirUrlTioanime(pathname, window.location.search, siguienteEstado);
      const qsDestino = urlDestino.includes("?") ? urlDestino.slice(urlDestino.indexOf("?") + 1) : "";
      const claveDestino = normalizarClaveRuta(pathname, qsDestino);
      if (modo === "push") marcarScrollArriba(claveDestino);
      modoUrlRef.current = modo;
    },
    [claveRutaActual, pathname]
  );

  function limpiar() {
    prepararNavegacionPaso(
      { search, sort, types: [], genres: [], status: "", yearFrom: "", yearTo: "", page: 1 },
      "push"
    );
    setTypes([]);
    setGenres([]);
    setStatus("");
    setYearFrom("");
    setYearTo("");
    setPage(1);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setShowFilters((value) => !value)}
          className={`rounded-md border px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.06em] transition ${
            activeFilters ? "border-accent bg-[var(--accent-soft)] text-accent-ink" : "border-line text-subtle hover:text-ink"
          }`}
        >
          Filtros {activeFilters ? `(${activeFilters})` : ""}
        </button>
        <button
          type="button"
          onClick={() => {
            fresh.current = true;
            setRefreshing(true);
            setReload((value) => value + 1);
          }}
          disabled={refreshing}
          className="rounded-md border border-line px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.06em] text-subtle transition hover:border-line-strong hover:text-ink disabled:opacity-40"
        >
          ↻ {refreshing ? "Actualizando" : "Actualizar"}
        </button>
        <input
          value={search}
          onChange={(event) => {
            const nextSearch = event.target.value;
            prepararNavegacionPaso({ ...estadoActual, search: nextSearch, page: 1 }, "replace");
            setSearch(nextSearch);
            setPage(1);
          }}
          placeholder="Buscar anime..."
          className="ml-auto w-full max-w-sm rounded-md border border-line bg-[var(--surface-raised)] px-4 py-2.5 text-sm text-ink placeholder-subtle outline-none focus:border-accent"
        />
      </div>

      {showFilters && (
        <Surface className="space-y-5 p-5">
          <div>
            <p className="mb-2 font-mono text-[11px] font-bold tracking-[0.08em] text-subtle">Tipo</p>
            <div className="flex flex-wrap gap-2">
              {TIPOS.map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  onClick={() => {
                    const nextTypes = alternar(types, value);
                    prepararNavegacionPaso({ ...estadoActual, types: nextTypes, page: 1 }, "push");
                    setTypes(nextTypes);
                    setPage(1);
                  }}
                  className={`rounded-full border px-3 py-2 text-[13px] transition ${
                    types.includes(value) ? "border-accent bg-[var(--accent-soft)] text-accent-ink" : "border-line text-subtle hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="space-y-2">
              <span className="block font-mono text-[11px] font-bold tracking-[0.08em] text-subtle">Estado</span>
              <select
                value={status}
                onChange={(event) => {
                  const nextStatus = event.target.value;
                  prepararNavegacionPaso({ ...estadoActual, status: nextStatus, page: 1 }, "push");
                  setStatus(nextStatus);
                  setPage(1);
                }}
                className="w-full rounded-md border border-line bg-[var(--surface-raised)] px-3 py-2.5 text-sm text-ink outline-none focus:border-accent"
              >
                {ESTADOS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="space-y-2">
              <span className="block font-mono text-[11px] font-bold tracking-[0.08em] text-subtle">Desde el año</span>
              <select
                value={yearFrom}
                onChange={(event) => {
                  const nextYearFrom = event.target.value;
                  prepararNavegacionPaso({ ...estadoActual, yearFrom: nextYearFrom, page: 1 }, "push");
                  setYearFrom(nextYearFrom);
                  setPage(1);
                }}
                className="w-full rounded-md border border-line bg-[var(--surface-raised)] px-3 py-2.5 text-sm text-ink outline-none focus:border-accent"
              >
                <option value="">Cualquiera</option>
                {[...ANIOS].reverse().map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
            <label className="space-y-2">
              <span className="block font-mono text-[11px] font-bold tracking-[0.08em] text-subtle">Hasta el año</span>
              <select
                value={yearTo}
                onChange={(event) => {
                  const nextYearTo = event.target.value;
                  prepararNavegacionPaso({ ...estadoActual, yearTo: nextYearTo, page: 1 }, "push");
                  setYearTo(nextYearTo);
                  setPage(1);
                }}
                className="w-full rounded-md border border-line bg-[var(--surface-raised)] px-3 py-2.5 text-sm text-ink outline-none focus:border-accent"
              >
                <option value="">Cualquiera</option>
                {ANIOS.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
          </div>

          <div>
            <p className="mb-2 font-mono text-[11px] font-bold tracking-[0.08em] text-subtle">Géneros</p>
            <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto pr-2">
              {GENEROS_TIOANIME.map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  onClick={() => {
                    const nextGenres = alternar(genres, value);
                    prepararNavegacionPaso({ ...estadoActual, genres: nextGenres, page: 1 }, "push");
                    setGenres(nextGenres);
                    setPage(1);
                  }}
                  className={`rounded-full border px-3 py-1.5 text-[13px] transition ${
                    genres.includes(value) ? "border-accent bg-[var(--accent-soft)] text-accent-ink" : "border-line text-subtle hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {activeFilters > 0 && (
            <button type="button" onClick={limpiar} className="font-mono text-[11px] font-bold tracking-[0.06em] text-subtle transition hover:text-accent-ink">
              × Limpiar filtros
            </button>
          )}
        </Surface>
      )}

      {error && (
        <Surface className="p-6 text-center">
          <p className="text-sm text-red-400">{error}</p>
          <button type="button" onClick={load} className="mt-3 font-mono text-[11px] text-accent-ink">Reintentar</button>
        </Surface>
      )}

      {series === null ? (
        <p className="py-16 text-center font-mono text-[13px] tracking-[0.08em] text-subtle">Cargando catálogo de TioAnime...</p>
      ) : series.length === 0 && !error ? (
        <Surface className="p-12 text-center">
          <p className="text-lg font-bold text-ink">Sin resultados</p>
          <p className="mt-1 text-sm text-subtle">Probá con otro término o cambiá los filtros.</p>
        </Surface>
      ) : (
        <div className="od-catalog-grid grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {series.map((anime) => {
            const estaGuardada = guardadas.some(
              (g) =>
                (g.slug && g.slug.toLowerCase() === anime.slug.toLowerCase()) ||
                (g.external_id && g.external_id.toLowerCase() === anime.slug.toLowerCase()) ||
                (g.title && anime.title && g.title.toLowerCase() === anime.title.toLowerCase())
            );
            return (
              <Link key={anime.slug} prefetch={false} href={`/explorar/tioanime/${anime.slug}`} className={`od-catalog-card group block rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${estaGuardada ? "opacity-60" : ""}`}>
                <div className="relative aspect-[2/3] overflow-hidden rounded-[10px] bg-[var(--surface-raised)] border border-line transition-colors group-hover:border-line-strong">
                  {estaGuardada && (
                    <span
                      className="absolute left-2 top-2 z-10 rounded-md border border-line bg-panel px-2 py-1 text-[11px] font-semibold text-ink shadow-sm"
                      aria-label="En biblioteca"
                    >
                      ▣ En biblioteca
                    </span>
                  )}
                  {anime.cover_url ? (
                    <PortadaMovil src={anime.cover_url} alt={anime.title} className="h-full w-full object-cover transition duration-500" loading="lazy" referrerPolicy="no-referrer" />
                  ) : <div className="grid h-full place-items-center text-[13px] text-subtle">Sin portada</div>}
                </div>
                <div className="px-1 pt-4">
                  <h3 className="line-clamp-2 text-base font-semibold leading-[1.25] text-ink transition-colors group-hover:text-accent-ink">{anime.title}</h3>
                  <p className="mt-1 font-mono text-[13px] text-faint">TioAnime</p>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {series && series.length > 0 && lastPage > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => {
              const siguiente = Math.max(1, page - 1);
              prepararNavegacionPaso({ ...estadoActual, page: siguiente }, "push");
              setPage(siguiente);
            }}
            className="rounded-md border border-line px-4 py-2 font-mono text-[11px] font-bold tracking-[0.06em] text-subtle disabled:opacity-40"
          >
            ← Anterior
          </button>
          <span className="font-mono text-[11px] tracking-[0.06em] text-subtle">Página {page} de {lastPage}</span>
          <button
            type="button"
            disabled={page >= lastPage}
            onClick={() => {
              const siguiente = page + 1;
              prepararNavegacionPaso({ ...estadoActual, page: siguiente }, "push");
              setPage(siguiente);
            }}
            className="rounded-md border border-line px-4 py-2 font-mono text-[11px] font-bold tracking-[0.06em] text-subtle disabled:opacity-40"
          >
            Siguiente →
          </button>
        </div>
      )}

      <p className="border-t border-line pt-6 text-center font-mono text-[11px] tracking-[0.06em] text-subtle">Catálogo, fichas y episodios provistos por TioAnime con su permiso</p>
    </div>
  );
}
