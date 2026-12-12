"use client";

import { PortadaMovil } from "@/components/fuentes/PortadaMovil";
import { useFichaMovil } from "@/components/anime/useFichaMovil";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  guardarEstadoFuente,
  guardarUltimaFuente,
  guardarUltimoExplorar,
  marcarScrollArriba,
  normalizarClaveRuta,
  useRestaurarScroll,
} from "@/lib/navegacionEstado";
import { HeroCarousel, type HeroItem } from "./HeroCarousel";
import { MediaRail } from "./MediaRail";
import { DISCOVER_GENRES } from "./DiscoverMenu";
import { EpisodeWatchLink } from "@/components/anime/EpisodeWatchLink";
import { SaveExternalAnimeButton } from "@/components/anime/SaveExternalAnimeButton";
import type { FichaJkanime } from "@/lib/jkanime";
import type { FichaTioanime } from "@/lib/tioanime";
import type { FichaMundodonghua } from "@/lib/mundodonghua";

const JkanimeCatalog = dynamic(() => import("@/components/anime/JkanimeCatalog").then(m => m.JkanimeCatalog));
const TioanimeCatalog = dynamic(() => import("@/components/anime/TioanimeCatalog").then(m => m.TioanimeCatalog));
const MundodonghuaCatalog = dynamic(() => import("@/components/anime/MundodonghuaCatalog").then(m => m.MundodonghuaCatalog));
const MiLista = dynamic(() => import("@/components/library/SeccionAnimeExterno").then(m => m.SeccionAnimeExterno));
type Source = "jkanime" | "tioanime" | "mundodonghua";
type Series = { slug: string; title: string; cover_url: string | null; type: string | null; status: string | null };
type Catalog = { series: Series[] };
type Saved = Series & { source: string; external_id: string; href: string; resume_href: string | null; last_episode_number: string | null; last_position_seconds: number; last_duration_seconds: number; completed: boolean };
type Progress = { episode_number: string; position_seconds: number; duration_seconds: number; completed: boolean };
type Detail = FichaJkanime | FichaTioanime | FichaMundodonghua;
const SOURCE_NAMES = { jkanime: "JKAnime", tioanime: "TioAnime", mundodonghua: "MundoDonghua" };
const DONGHUA_GENRES: Record<string, string> = { "accion": "Acción", "aventura": "Aventura", "comedia": "Comedia", "drama": "Drama", "fantasia": "Fantasía", "romance": "Romance", "sci-fi": "Ciencia Ficción", "sobrenatural": "Sobrenatural", "misterio": "Misterio" };
const TIO_GENRES: Record<string, string> = { "sci-fi": "ciencia-ficcion", "cosas-de-la-vida": "recuentos-de-la-vida", thriller: "suspenso" };
const ANILIST_GENRES_ES: Record<string, string> = {
  Action: "Acción", Adventure: "Aventura", Comedy: "Comedia", Drama: "Drama",
  Ecchi: "Ecchi", Fantasy: "Fantasía", Horror: "Terror", "Mahou Shoujo": "Chicas mágicas",
  Mecha: "Mecha", Music: "Música", Mystery: "Misterio", Psychological: "Psicológico",
  Romance: "Romance", "Sci-Fi": "Ciencia ficción", "Slice of Life": "Recuentos de la vida",
  Sports: "Deportes", Supernatural: "Sobrenatural", Thriller: "Suspenso",
};

function backdrop(source: Source, cover: string | null) {
  if (source !== "tioanime" || !cover) return null;
  // Ruta publicada por la ficha oficial; no acepta hosts ni URLs arbitrarias.
  const match = /^https:\/\/tioanime\.com\/uploads\/portadas\/(\d+)\.jpg$/.exec(cover);
  return match ? `https://tioanime.com/uploads/fondos/${match[1]}.jpg` : null;
}

function catalogUrl(source: Source, values: Record<string, string> = {}) {
  return `/explorar?${new URLSearchParams({ seccion: "animada", anime_fuente: source, vista: "catalogo", ...values })}`;
}

async function request<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, cache: "no-store" });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error ?? "La fuente no pudo responder. Probá nuevamente."), { status: res.status });
  return data as T;
}

function Poster({ item, onPreview, saved = false }: { item: Series; onPreview: (item: Series) => void; saved?: boolean }) {
  return <button className={`od-media-card text-left ${saved ? "opacity-60" : ""}`} onClick={() => onPreview(item)} aria-label={`Ver ficha de ${item.title}`}>
    <span className="od-media-thumb relative">
      {item.cover_url ? <PortadaMovil src={item.cover_url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : <span className="od-no-cover">Sin portada</span>}
      <span className="od-media-play" aria-hidden="true">▶</span>
      {saved && (
        <span
          className="absolute left-2 top-2 z-10 rounded-md border border-line bg-panel px-2 py-1 text-[11px] font-semibold text-ink shadow-sm"
          aria-label="En biblioteca"
        >
          ▣ En biblioteca
        </span>
      )}
    </span>
    <span className="od-media-title">{item.title}</span>
    <span className="od-media-meta">{[item.type, item.status].filter(Boolean).join(" · ") || "Serie animada"}</span>
  </button>;
}

/** Un riel fuera de pantalla no bloquea el catálogo ni dispara todos los géneros. */
function LazyRail({ title, source, query, load, onPreview, isSaved }: {
  title: string; source: Source; query: string;
  load: (query: string) => Promise<Catalog>; onPreview: (item: Series) => void; isSaved: (item: Series) => boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [data, setData] = useState<Catalog | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!root.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "160px" });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    setError("");
    load(query).then(value => { if (active) setData(value); }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [visible, load, query, attempt]);
  return <div ref={root} className="od-lazy-rail">
    <MediaRail title={title} href={catalogUrl(source, Object.fromEntries(new URLSearchParams(query)))}>
      {data?.series.map(item => <Poster key={item.slug} item={item} saved={isSaved(item)} onPreview={onPreview} />)}
      {!data && !error && Array.from({ length: 8 }, (_, i) => <div key={i} className="od-card-skeleton" aria-hidden="true" />)}
    </MediaRail>
    {error && <div className="od-message" role="status"><p>{error}</p><button onClick={() => setAttempt(value => value + 1)}>Reintentar {title}</button></div>}
    {data?.series.length === 0 && <p className="od-message">La fuente no tiene resultados en esta sección. <Link href={catalogUrl(source)} prefetch={false}>Ver catálogo completo</Link></p>}
  </div>;
}

function leerPaginaSheet(source: Source, slug: string): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = window.sessionStorage.getItem(`mt:animeSheetPage:${source}:${slug}`);
    const n = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(n) && n >= 1 ? n : 1;
  } catch {
    return 1;
  }
}

function AnimeSheet({ source, item, close, onLibraryChange }: { source: Source; item: Series; close: () => void; onLibraryChange: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pedirFicha = useFichaMovil();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [page, setPageState] = useState(() => leerPaginaSheet(source, item.slug));
  const setPage = useCallback((next: number) => {
    const clamped = Math.max(1, next);
    setPageState(clamped);
    try {
      window.sessionStorage.setItem(`mt:animeSheetPage:${source}:${item.slug}`, String(clamped));
    } catch {}
  }, [source, item.slug]);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [progressError, setProgressError] = useState(false);
  const closeRef = useRef(close); closeRef.current = close;
  useEffect(() => {
    const node = dialog.current;
    const previousOverflow = document.body.style.overflow;
    const previousUrl = location.pathname + location.search;
    if (location.hash !== "#ficha-anime") history.pushState({ ...history.state, odAnimeSheet: { source, item } }, "", `${previousUrl}#ficha-anime`);
    const back = () => { if (location.hash !== "#ficha-anime") closeRef.current(); };
    window.addEventListener("popstate", back);
    node?.showModal(); document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", back);
      document.body.style.overflow = previousOverflow;
      node?.close();
      if (location.hash === "#ficha-anime") history.replaceState(history.state, "", previousUrl);
    };
  }, []);
  const dismiss = () => { if (location.hash === "#ficha-anime") history.back(); else close(); };
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 25000);
    setLoading(true); setError("");
    pedirFicha<Detail>(`/api/anime/${source}/${encodeURIComponent(item.slug)}?page=${page}`, controller.signal)
      .then(value => { if (active) setDetail(value); })
      .catch(err => { if (active) setError(controller.signal.aborted ? "La fuente tardó demasiado. Podés reintentar o abrir la ficha completa." : err.message); })
      .finally(() => { clearTimeout(timer); if (active) setLoading(false); });
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [source, item.slug, page, attempt, pedirFicha]);
  const detailId = detail ? String(detail.id) : null;
  useEffect(() => {
    if (!detailId) return;
    const controller = new AbortController();
    setProgressError(false);
    request<{ episodes: Progress[] }>(`/api/anime/externo/progreso?source=${source}&id=${encodeURIComponent(detailId)}`, controller.signal)
      .then(value => setProgress(value.episodes))
      .catch(err => { if (!controller.signal.aborted && err.status !== 401) setProgressError(true); });
    return () => controller.abort();
  }, [source, detailId]);
  const episodeHref = (number: string) => `/explorar/${source}/${item.slug}/${number}`;
  const latest = progress[0];
  return <dialog ref={dialog} className="od-dialog" aria-labelledby="od-sheet-title" onCancel={event => { event.preventDefault(); dismiss(); }} onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
    <div className="od-dialog-head">
      {item.cover_url && <PortadaMovil src={item.cover_url} alt="" referrerPolicy="no-referrer" />}
      <button className="od-dialog-close" onClick={dismiss} aria-label="Cerrar ficha">×</button>
      <h2 id="od-sheet-title">{detail?.title ?? item.title}</h2>
    </div>
    <div className="od-dialog-body">
      <p className="od-media-meta">{[SOURCE_NAMES[source], detail?.type ?? item.type, detail?.status ?? item.status, detail && `${detail.total_episodes} episodios`].filter(Boolean).join(" · ")}</p>
      <div className="od-hero-actions">
        {latest && !latest.completed && <EpisodeWatchLink replace className="od-primary" href={episodeHref(latest.episode_number)}>▶ Continuar · Ep. {latest.episode_number} · {Math.floor(latest.position_seconds / 60)}:{String(Math.floor(latest.position_seconds % 60)).padStart(2, "0")}</EpisodeWatchLink>}
        <Link replace className="od-outline" href={`/explorar/${source}/${item.slug}`} prefetch={false}>Ficha completa →</Link>
        {detail && <SaveExternalAnimeButton anime={{ source, external_id: String(detail.id), slug: item.slug, title: detail.title, cover_url: detail.cover_url, type: detail.type, status: detail.status, total_episodes: detail.total_episodes }} onChange={onLibraryChange} />}
      </div>
      {detail?.description && <p className="od-synopsis">{detail.description}</p>}
      {detail?.genres && <div className="od-genre-tags">{detail.genres.map(genre => <span key={genre}>{genre}</span>)}</div>}
      <h3>Episodios</h3>
      {progressError && <p role="status">No se pudo consultar tu progreso. Abrí la ficha completa para reintentarlo.</p>}
      {loading && <p role="status">Cargando episodios de {SOURCE_NAMES[source]}…</p>}
      {error && <div role="alert" className="od-message">{error} <button onClick={() => setAttempt(value => value + 1)}>Reintentar</button></div>}
      {!loading && !error && detail?.episodes.map(episode => {
        const watched = progress.find(entry => entry.episode_number === episode.number);
        return <EpisodeWatchLink replace key={episode.id} className="od-episode" href={episodeHref(episode.number)}>
          <span className="od-episode-number">{episode.number}</span><span>{episode.title || `Episodio ${episode.number}`}<small>{watched?.completed ? "Ya visto" : watched?.position_seconds ? `Continuar desde ${Math.floor(watched.position_seconds / 60)}:${String(Math.floor(watched.position_seconds % 60)).padStart(2, "0")}` : "Reproducir en la fuente"}</small></span><span aria-hidden="true">▶</span>
        </EpisodeWatchLink>;
      })}
      {!loading && !error && detail?.episodes.length === 0 && <p>Esta serie todavía no tiene episodios disponibles.</p>}
      {detail && detail.last_page > 1 && <div className="od-pagination"><button disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>← Anterior</button><span>Página {page} de {detail.last_page}</span><button disabled={loading || page >= detail.last_page} onClick={() => setPage(page + 1)}>Siguiente →</button></div>}
    </div>
  </dialog>;
}

export function AnimeDiscover({ source }: { source: Source }) {
  // La barra móvil navega sin recargar: la vista debe seguir la URL, también
  // con Atrás/Adelante. Los filtros internos del catálogo conservan su estado.
  const router = useRouter();
  const pathname = usePathname() || "/explorar";
  const params = useSearchParams();
  const initial = useMemo(() => Object.fromEntries(params), [params]);
  const paramsTexto = params.toString();
  const directory = initial.vista === "catalogo";
  const myList = initial.vista === "milista";
  const historyView = initial.vista === "historial";
  const personalView = myList || historyView;
  const listUrl = `/explorar?seccion=animada&anime_fuente=${source}&vista=milista`;
  const historyUrl = `/explorar?seccion=animada&anime_fuente=${source}&vista=historial`;
  const [recent, setRecent] = useState<Series[] | null>(null);
  const [error, setError] = useState("");
  const [library, setLibrary] = useState<Saved[]>([]);
  const [historyItems, setHistoryItems] = useState<Saved[]>([]);
  const [accountError, setAccountError] = useState("");
  const [accountVersion, setAccountVersion] = useState(0);
  const [selected, setSelected] = useState<Series | null>(null);
  type AniCard = {
    id: number;
    title: string;
    cover_url: string | null;
    banner_url: string | null;
    description: string | null;
    format: string | null;
    status: string | null;
    genres?: string[];
  };
  const [seasonalPool, setSeasonalPool] = useState<AniCard[] | null>(null);
  useEffect(() => {
    // Si el usuario cambia de fuente o pasa al catálogo, cerramos el modal abierto
    // y reemplazamos su hash para no dejar una ficha huérfana en el historial.
    if (location.hash === "#ficha-anime") {
      const sheet = history.state?.odAnimeSheet;
      if (sheet?.source !== source || directory || personalView) {
        history.replaceState(history.state, "", location.pathname + location.search);
      }
    }
    setSelected(null);
  }, [source, directory, personalView]);
  useEffect(() => {
    // Persistimos la vista de Descubrir / Mi lista para regresar al mismo lugar.
    if (directory) return;
    const urlActual = paramsTexto
      ? `/explorar?${paramsTexto}`
      : `/explorar?seccion=animada&anime_fuente=${source}`;
    guardarUltimaFuente("anime", source);
    guardarEstadoFuente("anime", source, urlActual);
    guardarUltimoExplorar("anime", urlActual);
  }, [source, directory, paramsTexto]);
  const claveScrollDiscover = useMemo(
    () => normalizarClaveRuta(pathname, paramsTexto || `seccion=animada&anime_fuente=${source}`),
    [pathname, paramsTexto, source]
  );
  useRestaurarScroll(claveScrollDiscover, recent !== null, !directory && !personalView);
  useEffect(() => {
    // El gesto Atrás cierra la ficha; Adelante restaura esa misma ficha sin
    // agregar otra entrada. Al reproducir se reemplaza solo la entrada modal.
    const restore = () => {
      const sheet = history.state?.odAnimeSheet;
      setSelected(location.hash === "#ficha-anime" && sheet?.source === source && typeof sheet.item?.slug === "string" ? sheet.item : null);
    };
    restore(); window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [source]);
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);
  // La caché pertenece a esta vista/cuenta; nunca se comparte progreso en una caché pública.
  const requests = useRef(new Map<string, Promise<Catalog>>());
  const pedirCatalogo = useFichaMovil();
  const controllers = useRef(new Set<AbortController>());
  useEffect(() => {
    requests.current.clear();
    setRecent(null);
    setError("");
  }, [source]);
  const load = useCallback((query: string) => {
    const existing = requests.current.get(query);
    if (existing) return existing;
    const controller = new AbortController(); controllers.current.add(controller);
    const timer = setTimeout(() => controller.abort(), 25000);
    const pending = pedirCatalogo<Catalog>(`/api/anime/${source}?${query}`, controller.signal)
      .catch(err => { requests.current.delete(query); throw err; })
      .finally(() => { clearTimeout(timer); controllers.current.delete(controller); });
    requests.current.set(query, pending);
    return pending;
  }, [source, pedirCatalogo]);
  useEffect(() => { const active = controllers.current; return () => { active.forEach(controller => controller.abort()); }; }, []);
  useEffect(() => {
    if (directory || personalView) return;
    let active = true; setError("");
    load("page=1").then(data => { if (active) setRecent(data.series); }).catch(err => { if (active) setError(err.name === "AbortError" ? "La fuente tardó demasiado. Reintentá la carga." : err.message); });
    return () => { active = false; };
  }, [load, directory, personalView, attempt]);
  const cargarBiblioteca = useCallback(() => {
    const controller = new AbortController();
    setAccountError("");
    Promise.all([
      request<Saved[]>("/api/anime/externo/biblioteca", controller.signal),
      request<{ historial: Saved[]; continuar: Saved[] }>("/api/anime/externo/historial", controller.signal),
    ]).then(([saved, watched]) => {
      // Las referencias antiguas usan el id como ruta cuando no tienen slug,
      // igual que su enlace canónico de biblioteca; nunca abrir /null.
      setLibrary(saved.filter(entry => entry.source === source).map(entry => ({ ...entry, slug: entry.slug || entry.external_id })));
      setHistoryItems([...watched.continuar, ...watched.historial].filter(entry => entry.source === source)
        .filter((entry, i, all) => all.findIndex(other => other.external_id === entry.external_id) === i));
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err.status === 401) { setLibrary([]); setHistoryItems([]); }
      else setAccountError(err.message);
    });
    return () => controller.abort();
  }, [source]);

  useEffect(() => {
    if (directory || personalView) return;
    const cancelar = cargarBiblioteca();
    window.addEventListener("focus", cargarBiblioteca);
    window.addEventListener("pageshow", cargarBiblioteca);
    return () => {
      cancelar();
      window.removeEventListener("focus", cargarBiblioteca);
      window.removeEventListener("pageshow", cargarBiblioteca);
    };
  }, [source, directory, personalView, accountVersion, cargarBiblioteca]);

  // Cargamos animes aleatorios de la temporada actual desde AniList con arte oficial verificado
  // separados del estado `recent` para no duplicar pedidos ni rebarajar cuando llega Novedades.
  useEffect(() => {
    if (directory || personalView || source === "mundodonghua" || seasonalPool) return;
    const controller = new AbortController();
    fetch("/api/anime?season=actual&sort=trending", { signal: controller.signal })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (controller.signal.aborted || !data?.anime?.length) return;
        const list: AniCard[] = data.anime;
        // Priorizamos animes de la temporada en emisión que cuenten con arte oficial de estudio
        const conBanner = list.filter(a => Boolean(a.banner_url));
        const pool = conBanner.length >= 4 ? conBanner : list;
        // Barajamos aleatoriamente para que en cada recarga/visita no se repitan de forma estática
        const aleatorios = [...pool].sort(() => Math.random() - 0.5).slice(0, 6);
        setSeasonalPool(aleatorios);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [source, directory, personalView, seasonalPool]);

  const title = SOURCE_NAMES[source];
  const seasonalHeroes = useMemo<HeroItem[] | null>(() => {
    if (source === "mundodonghua" || !seasonalPool?.length) return null;
    return seasonalPool.map(anime => {
      const matchingRecent = recent?.find(r =>
        r.title.toLowerCase().trim() === anime.title.toLowerCase().trim() ||
        r.title.toLowerCase().includes(anime.title.toLowerCase()) ||
        anime.title.toLowerCase().includes(r.title.toLowerCase())
      );

      const targetHref = matchingRecent
        ? `/explorar/${source}/${matchingRecent.slug}`
        : `/explorar?seccion=animada&anime_fuente=${source}&vista=catalogo&q=${encodeURIComponent(anime.title)}`;

      const genresEs = (anime.genres ?? [])
        .slice(0, 3)
        .map(g => ANILIST_GENRES_ES[g] ?? g)
        .join(" · ");

      return {
        id: `seasonal-${anime.id}`,
        title: anime.title,
        image: anime.cover_url,
        backdrop: anime.banner_url,
        artworkTitle: anime.title,
        poster: true,
        description: anime.description,
        badges: ["TEMPORADA ACTUAL", anime.format ? anime.format.toUpperCase() : "TV"],
        meta: genresEs || [title, anime.format, anime.status].filter(Boolean).join(" · "),
        href: targetHref,
        action: "Ver serie",
        extra: matchingRecent ? (
          <button className="od-outline" onClick={() => setSelected(matchingRecent)}>
            Episodios
          </button>
        ) : (
          <Link className="od-outline" href={targetHref} prefetch={false}>
            Buscar en {title} →
          </Link>
        ),
      };
    });
  }, [source, seasonalPool, recent, title]);

  const isItemSaved = useCallback(
    (item: Series) => {
      const itemSlug = (item.slug || "").toLowerCase().trim();
      const itemTitle = (item.title || "").toLowerCase().trim();
      return library.some((entry) => {
        const entrySlug = (entry.slug || "").toLowerCase().trim();
        const entryExt = (entry.external_id || "").toLowerCase().trim();
        const entryTitle = (entry.title || "").toLowerCase().trim();
        if (itemSlug && (entrySlug === itemSlug || entryExt === itemSlug)) return true;
        if (itemTitle && entryTitle && entryTitle === itemTitle) return true;
        return false;
      });
    },
    [library]
  );
  const continuing = historyItems.filter(entry => !entry.completed && entry.resume_href);
  const genre = (id: string) => source === "tioanime" ? TIO_GENRES[id] ?? id : source === "mundodonghua" ? DONGHUA_GENRES[id] ?? id : id;

  const heroItems: HeroItem[] | null = (seasonalHeroes && seasonalHeroes.length > 0)
    ? seasonalHeroes
    : (recent?.length
      ? recent.slice(0, 5).map(item => ({
          id: item.slug,
          title: item.title,
          image: item.cover_url,
          poster: true,
          artworkTitle: item.title,
          backdrop: backdrop(source, item.cover_url),
          badges: [source === "mundodonghua" ? "DONGHUA DESTACADO" : "RECIÉN SALIDO"],
          meta: [title, item.type, item.status].filter(Boolean).join(" · "),
          href: `/explorar/${source}/${item.slug}`,
          action: "Ver serie",
          extra: <button className="od-outline" onClick={() => setSelected(item)}>Episodios</button>,
        }))
      : null);
  return <div className="od-discover" data-od-id="anime-discover">
    <nav className="od-tabs hidden md:flex" aria-label="Descubrir anime">
      <Link aria-current={!directory && !personalView ? "page" : undefined} href={`/explorar?seccion=animada&anime_fuente=${source}`} prefetch={false}>Descubrir</Link>
      <Link aria-current={directory && (!initial.sort || initial.sort === "recent") && !initial.status ? "page" : undefined} href={catalogUrl(source)} prefetch={false}>Todos los títulos</Link>
      {source === "jkanime" && <Link aria-current={directory && initial.sort === "popularidad" ? "page" : undefined} href={catalogUrl(source, { sort: "popularidad" })} prefetch={false}>Populares</Link>}
      <Link aria-current={directory && initial.status === (source === "jkanime" ? "emision" : source === "tioanime" ? "1" : "emision") ? "page" : undefined} href={catalogUrl(source, { status: source === "jkanime" ? "emision" : source === "tioanime" ? "1" : "emision" })} prefetch={false}>En emisión</Link>
      {source === "mundodonghua" && <Link aria-current={directory && initial.status === "finalizados" ? "page" : undefined} href={catalogUrl(source, { status: "finalizados" })} prefetch={false}>Finalizadas</Link>}
      {source === "jkanime" && <Link aria-current={directory && initial.sort === "nombre" ? "page" : undefined} href={catalogUrl(source, { sort: "nombre" })} prefetch={false}>A–Z</Link>}
      <Link aria-current={personalView ? "page" : undefined} href={listUrl} prefetch={false}>Mi lista</Link>
    </nav>
    {personalView ? <>
      <div className="mb-5 flex justify-end"><Link className="od-outline" href={historyView ? listUrl : historyUrl} prefetch={false}>{historyView ? "← Volver a Mi lista" : "Ver historial"}</Link></div>
      <MiLista busqueda={initial.q ?? ""} soloGuardados={myList} soloHistorial={historyView} />
    </> : directory ? <>{source === "jkanime" ? <JkanimeCatalog initial={initial} /> : source === "tioanime" ? <TioanimeCatalog initial={initial} /> : <MundodonghuaCatalog initial={initial} />}</> : <>
      {heroItems?.length ? <div className="od-fullbleed"><HeroCarousel heading="h2" items={heroItems} /></div> : !error && recent === null ? <div className="od-hero-skeleton" role="status">Cargando novedades de {title}…</div> : null}
      <form
        className="od-discover-tools mt-4 md:mt-6"
        role="search"
        aria-label={`Buscar en ${title}`}
        onSubmit={event => {
          event.preventDefault();
          const destino = search.trim() ? catalogUrl(source, { q: search.trim() }) : catalogUrl(source);
          marcarScrollArriba(destino);
          router.push(destino);
        }}
      >
        <input name="q" value={search} onChange={event => setSearch(event.target.value)} placeholder={`Buscar en ${title}…`} aria-label={`Buscar todas las series de ${title}`} type="search" />
        <button type="submit" aria-label="Buscar">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>
          </svg>
        </button>
      </form>
      {error && <div className="od-message" role="alert"><p>{error}</p><button onClick={() => setAttempt(value => value + 1)}>Reintentar {title}</button></div>}
      {accountError && <div className="od-message">No se pudo consultar tu lista: {accountError} <button onClick={() => setAccountVersion(value => value + 1)}>Reintentar lista</button></div>}
      {continuing.length > 0 && <MediaRail title="Continuar viendo" wide href={historyUrl}>
        {continuing.map(item => <div className="od-media-card" key={item.external_id}>
          <EpisodeWatchLink className="od-media-thumb" href={item.resume_href!}>
            {item.cover_url && <PortadaMovil src={item.cover_url} alt={item.title} loading="lazy" referrerPolicy="no-referrer" />}
            <span className="od-media-play" aria-hidden="true">▶</span>
            {item.last_duration_seconds > 0 && <span className="od-media-progress"><span style={{ width: `${Math.min(100, item.last_position_seconds / item.last_duration_seconds * 100)}%` }} /></span>}
          </EpisodeWatchLink>
          <Link className="od-media-title" href={item.href}>{item.title}</Link>
          <span className="od-media-meta">Episodio {item.last_episode_number} · {Math.floor(item.last_position_seconds / 60)}:{String(Math.floor(item.last_position_seconds % 60)).padStart(2, "0")}</span>
        </div>)}
      </MediaRail>}
      {recent && <MediaRail title={`Novedades de ${title}`} href={catalogUrl(source)}>{recent.map(item => <Poster key={item.slug} item={item} onPreview={setSelected} saved={isItemSaved(item)} />)}</MediaRail>}
      <section className="od-genres" aria-labelledby="od-genres-title"><h2 id="od-genres-title">¿Qué te gustaría ver?</h2><p>Elegí un género y explorá su catálogo completo.</p><div className="od-genre-grid">{DISCOVER_GENRES.map(([id, label]) => <Link key={id} href={catalogUrl(source, { genre: genre(id) })} prefetch={false}>{label}<span aria-hidden="true">↗</span></Link>)}</div></section>
      {recent && source === "jkanime" && <LazyRail title="Populares en JKAnime" source={source} query="sort=popularidad" load={load} onPreview={setSelected} isSaved={isItemSaved} />}
      {recent && <LazyRail title="En emisión" source={source} query={`status=${source === "jkanime" ? "emision" : source === "tioanime" ? "1" : "emision"}`} load={load} onPreview={setSelected} isSaved={isItemSaved} />}
      {recent && source === "mundodonghua" && <LazyRail title="Series finalizadas" source={source} query="status=finalizados" load={load} onPreview={setSelected} isSaved={isItemSaved} />}
      {recent && source === "mundodonghua" && <LazyRail title="Cultivación y Artes Marciales" source={source} query="genre=Cultivación" load={load} onPreview={setSelected} isSaved={isItemSaved} />}
      {library.length > 0 && <MediaRail title="Tu lista" href={listUrl}>{library.map(item => <Poster key={item.external_id} item={item} saved onPreview={setSelected} />)}</MediaRail>}
      {recent && [["accion", "Acción sin pausa"], ["fantasia", "Mundos de fantasía"], ["romance", "Historias de romance"], ["comedia", "Un momento de comedia"], ["sci-fi", "Ciencia ficción"]].map(([id, label]) => <LazyRail key={id} title={label} source={source} query={`genre=${genre(id)}`} load={load} onPreview={setSelected} isSaved={isItemSaved} />)}
      <div className="od-catalog-cta"><h2>Hay mucho más por descubrir</h2><p>Todos los títulos, filtros por género y episodios disponibles en {title}.</p><Link href={catalogUrl(source)} className="od-primary" prefetch={false}>Explorar catálogo completo →</Link></div>
      <p className="od-source-credit">Catálogo, fichas y episodios de <a href={source === "jkanime" ? "https://jkanime.net/" : source === "tioanime" ? "https://tioanime.com/" : "https://www.mundodonghua.com/"} target="_blank" rel="noopener noreferrer">{title} ↗</a>, con su permiso. Disponibilidad según la fuente.</p>
    </>}
    {selected && <AnimeSheet key={selected.slug} source={source} item={selected} close={() => setSelected(null)} onLibraryChange={() => setAccountVersion(value => value + 1)} />}
  </div>;
}
