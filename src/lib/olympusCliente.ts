import { fuenteNativaDisponible, traerJson, traerTexto, DesafioPendiente } from "./fuenteNativa";
import { OLYMPUS_WEB, leerNovedadesOlympus, leerPortadaOlympus, type FiltrosOlympus } from "./olympus";
import { cargarConCacheAndroid } from "./androidCache";
import { aliasOlympus } from "./referenciasLectura";
import { portadaOlympusVigente } from "./portadasOlympus";

export interface SerieOlympus {
  id: number;
  slug: string;
  title: string;
  cover_url: string | null;
  status: string | null;
  chapter_count: number | null;
  total_views?: number;
  type: string;
  url_original: string;
  ultimos?: { id: number; name: string; published_at: string }[];
}

export interface CapituloOlympus {
  id: number;
  name: string;
  published_at: string;
  team: string;
}

export interface CapituloDataOlympus {
  id: number;
  name: string;
  title: string | null;
  pages: string[];
  prev: { id: number; name: string } | null;
  next: { id: number; name: string } | null;
  url_original: string;
  slug?: string;
}

function normalizarTexto(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function mapearSerieNativa(item: Record<string, unknown>): SerieOlympus {
  const tipo = String(item.type || "comic");
  const slug = String(item.slug ?? "");
  return {
    id: Number(item.id),
    slug,
    title: String(item.name ?? ""),
    cover_url: typeof item.cover === "string" ? portadaOlympusVigente(item.cover) : null,
    status:
      item.status && typeof item.status === "object"
        ? String((item.status as Record<string, unknown>).name ?? "")
        : null,
    chapter_count: typeof item.chapter_count === "number" ? item.chapter_count : null,
    total_views: Number(item.total_views) || 0,
    type: tipo,
    url_original: `${OLYMPUS_WEB}/series/${tipo}-${slug}`,
  };
}

const indiceFiltradoNativoCache = new Map<string, { items: SerieOlympus[]; expiresAt: number }>();

/**
 * Recorre todas las páginas del subconjunto filtrado (género/estado/tipo) cuando
 * se combina una búsqueda por texto con filtros que `/api/series/list` no trae.
 */
async function obtenerIndiceFiltradoNativo(filtros: FiltrosOlympus, signal?: AbortSignal): Promise<SerieOlympus[]> {
  const clave = `${filtros.genero ?? ""}:${filtros.estado ?? ""}:${filtros.tipo ?? ""}`;
  const ahora = Date.now();
  const guardado = indiceFiltradoNativoCache.get(clave);
  if (guardado && guardado.expiresAt > ahora) return guardado.items;

  const armarUrl = (p: number) => {
    const qs = new URLSearchParams({ page: String(p) });
    if (filtros.genero) qs.set("genres", String(filtros.genero));
    if (filtros.estado) qs.set("status", String(filtros.estado));
    if (filtros.tipo) qs.set("type", filtros.tipo);
    return `${OLYMPUS_WEB}/api/series?${qs.toString()}`;
  };

  type RespPagina = {
    data: { series: { last_page: number; data: Record<string, unknown>[] } };
  };

  const primera = await traerJson<RespPagina>(armarUrl(1));
  const todas: SerieOlympus[] = (primera.data?.series?.data ?? []).map(mapearSerieNativa);
  const totalPaginas = Math.max(1, primera.data?.series?.last_page ?? 1);
  if (signal && (!todas.length || totalPaginas > 150)) throw new Error("Índice de Olympus no disponible");

  if (totalPaginas > 1) {
    const LOTE = 6;
    for (let desde = 2; desde <= totalPaginas; desde += LOTE) {
      if (signal?.aborted) throw new DOMException("Carga cancelada", "AbortError");
      const lote = [];
      for (let p = desde; p < desde + LOTE && p <= totalPaginas; p++) {
        const consulta = traerJson<RespPagina>(armarUrl(p));
        lote.push(signal ? consulta : consulta.catch(() => null));
      }
      const resultados = await Promise.all(lote);
      for (const r of resultados) {
        if (signal && !r?.data?.series?.data?.length) throw new Error("Índice incompleto de Olympus");
        if (!r?.data?.series?.data) continue;
        todas.push(...r.data.series.data.map(mapearSerieNativa));
      }
    }
  }

  indiceFiltradoNativoCache.set(clave, { items: todas, expiresAt: ahora + 15 * 60_000 });
  return todas;
}

async function portadaNativa() {
  const datos = await traerJson<Parameters<typeof leerPortadaOlympus>[0]>(`${OLYMPUS_WEB}/api/homepage`);
  return leerPortadaOlympus(datos);
}

/** Consulta directa mediante el puente nativo de Android o Windows PC. */
async function catalogoNativoDirecto(
  page: number,
  filtros: FiltrosOlympus
): Promise<{
  series: SerieOlympus[];
  page: number;
  last_page: number;
  total: number;
}> {
  const sinFiltros = !filtros.q && !filtros.genero && !filtros.estado && !filtros.tipo;
  if (sinFiltros && filtros.orden === "populares") {
    const { populares } = await portadaNativa();
    if (!populares.length) throw new Error("Olympus no devolvió sus populares");
    return { series: populares, page: 1, last_page: 1, total: populares.length };
  }
  if (sinFiltros && (filtros.orden === "novedades" || !filtros.orden)) {
    try {
      const html = await traerTexto(`${OLYMPUS_WEB}/capitulos?page=${page}`);
      return leerNovedadesOlympus(html, page);
    } catch (err) {
      if (err instanceof DesafioPendiente) throw err;
      if (page === 1) {
        const home = await portadaNativa().catch(() => null);
        if (home?.novedades.length) {
          return { series: home.novedades, page, last_page: 1, total: home.novedades.length };
        }
      }
      // Si falla la extracción de Nuxt, cae al catálogo estándar
    }
  }

  // Solo como respaldo de los dos órdenes globales. /series/list omite las
  // métricas, así que ambos comparten el mismo índice y su caché en el dispositivo.
  if (sinFiltros && (filtros.orden === "vistas" || filtros.orden === "capitulos")) {
    const indice = await cargarConCacheAndroid("olympus:metricas:v1", signal =>
      obtenerIndiceFiltradoNativo({}, signal), {
        publicCache: true, freshForMs: 6 * 3600000, maxAgeMs: 86400000, timeoutMs: 30000,
      });
    const clave = filtros.orden === "vistas" ? "total_views" : "chapter_count";
    const ordenadas = [...indice].sort((a, b) => (b[clave] ?? 0) - (a[clave] ?? 0));
    return { series: ordenadas.slice((page - 1) * 24, page * 24), page, last_page: Math.ceil(indice.length / 24), total: indice.length };
  }

  // La API /api/series de Olympus ignora el texto buscado y solo devuelve 15 series
  // ordenadas A-Z por página. Para buscar en todo el catálogo se usa /api/series/list
  // (una sola petición cacheada 15 min) o las páginas del subconjunto cuando hay género/estado.
  if (filtros.q?.trim()) {
    const qNorm = normalizarTexto(filtros.q);
    let candidatas: SerieOlympus[];
    if (!filtros.genero && !filtros.estado) {
      const indice = await obtenerIndiceSeriesNativo();
      candidatas = indice
        .filter((item) => !filtros.tipo || item.type === filtros.tipo)
        .map((item) => ({
          id: Number(item.id),
          slug: String(item.slug ?? ""),
          title: String(item.name ?? ""),
          cover_url: typeof item.cover === "string" ? portadaOlympusVigente(item.cover) : null,
          status: null,
          chapter_count: null,
          type: String(item.type || "comic"),
          url_original: `${OLYMPUS_WEB}/series/${item.type || "comic"}-${item.slug}`,
        }));
    } else {
      candidatas = await obtenerIndiceFiltradoNativo(filtros);
    }

    const coincidencias = candidatas
      .filter((item) => normalizarTexto(item.title).includes(qNorm))
      .sort((a, b) => a.title.localeCompare(b.title, "es"));

    const porPagina = 24;
    const lastPage = Math.max(1, Math.ceil(coincidencias.length / porPagina));
    const paginaActual = Math.min(Math.max(1, page), lastPage);
    const inicio = (paginaActual - 1) * porPagina;
    return {
      series: coincidencias.slice(inicio, inicio + porPagina),
      page: paginaActual,
      last_page: lastPage,
      total: coincidencias.length,
    };
  }

  const qs = new URLSearchParams({ page: String(page) });
  if (filtros.genero) qs.set("genres", String(filtros.genero));
  if (filtros.estado) qs.set("status", String(filtros.estado));
  if (filtros.tipo) qs.set("type", filtros.tipo);

  const res = await traerJson<{
    data: {
      series: {
        current_page: number;
        last_page: number;
        total: number;
        data: Record<string, unknown>[];
      };
    };
  }>(`${OLYMPUS_WEB}/api/series?${qs.toString()}`);

  const s = res.data.series;
  const series: SerieOlympus[] = (s.data ?? []).map(mapearSerieNativa);

  return {
    series,
    page: s.current_page,
    last_page: s.last_page,
    total: s.total,
  };
}

type EntradaIndice = { id: number; slug: string; type: string; name?: string; cover?: string | null };
let catalogoListCache: { data: EntradaIndice[]; expiresAt: number } | null = null;
let indiceEnCurso: Promise<EntradaIndice[]> | null = null;

async function obtenerIndiceSeriesNativo(): Promise<EntradaIndice[]> {
  const ahora = Date.now();
  if (catalogoListCache && catalogoListCache.expiresAt > ahora) {
    return catalogoListCache.data;
  }
  // Varias tarjetas visibles pueden necesitar el mismo índice a la vez.
  indiceEnCurso ??= traerJson<{ data: EntradaIndice[] }>(`${OLYMPUS_WEB}/api/series/list`).then(res => {
    if (!Array.isArray(res?.data)) throw new Error("Índice de Olympus no disponible");
    catalogoListCache = { data: res.data, expiresAt: Date.now() + 15 * 60_000 };
    return res.data;
  }).finally(() => { indiceEnCurso = null; });
  return indiceEnCurso;
}

export async function recuperarPortadaOlympus(id: string): Promise<string | null> {
  if (!fuenteNativaDisponible()) return null;
  const indice = await obtenerIndiceSeriesNativo();
  const exactas = indice.filter(s => s.slug === id || String(s.id) === id);
  const serie = exactas.length ? (exactas.length === 1 ? exactas[0] : null) : aliasOlympus(id, indice);
  return serie?.cover ? portadaOlympusVigente(serie.cover) : null;
}

const capitulosNativosCache = new Map<string, { chapters: CapituloOlympus[]; expiresAt: number }>();

async function obtenerCapitulosSerieNativo(slug: string, fresco = false): Promise<CapituloOlympus[]> {
  const ahora = Date.now();
  if (!fresco) {
    const guardado = capitulosNativosCache.get(slug);
    if (guardado && guardado.expiresAt > ahora) {
      return guardado.chapters;
    }
  }

  const rCaps = await traerJson<{
    data: Record<string, unknown>[];
    meta?: { current_page: number; last_page: number; total: number };
  }>(`${OLYMPUS_WEB}/api/series/${encodeURIComponent(slug)}/chapters?page=1`);

  const chapters: CapituloOlympus[] = (rCaps.data ?? []).map((c) => ({
    id: Number(c.id),
    name: String(c.name ?? ""),
    published_at: String(c.published_at ?? ""),
    team:
      c.team && typeof c.team === "object"
        ? String((c.team as Record<string, unknown>).name ?? "Olympus Scanlation")
        : "Olympus Scanlation",
  }));

  const totalPaginas = rCaps.meta?.last_page ?? 1;
  if (totalPaginas > 1) {
    const LOTE = 6;
    for (let desde = 2; desde <= totalPaginas; desde += LOTE) {
      const lote = [];
      for (let p = desde; p < desde + LOTE && p <= totalPaginas; p++) {
        lote.push(
          traerJson<{ data: Record<string, unknown>[] }>(
            `${OLYMPUS_WEB}/api/series/${encodeURIComponent(slug)}/chapters?page=${p}`
          ).catch(() => null)
        );
      }
      const resultados = await Promise.all(lote);
      for (const res of resultados) {
        if (!res?.data?.length) throw new Error("Listado incompleto de Olympus");
        for (const c of res.data) {
          chapters.push({
            id: Number(c.id),
            name: String(c.name ?? ""),
            published_at: String(c.published_at ?? ""),
            team:
              c.team && typeof c.team === "object"
                ? String((c.team as Record<string, unknown>).name ?? "Olympus Scanlation")
                : "Olympus Scanlation",
          });
        }
      }
    }
  }

  if (!Array.isArray(rCaps.data) || (rCaps.meta?.total != null && chapters.length !== Number(rCaps.meta.total))) {
    throw new Error("Listado incompleto de Olympus");
  }
  if (capitulosNativosCache.size >= 200) {
    const primero = capitulosNativosCache.keys().next().value;
    if (primero !== undefined) capitulosNativosCache.delete(primero);
  }
  capitulosNativosCache.set(slug, { chapters, expiresAt: ahora + 10 * 60_000 });
  return chapters;
}

/** Consulta de la ficha y lista completa de capítulos mediante el puente nativo. */
async function serieNativaDirecta(slug: string, tipo?: string, fresco = false): Promise<{
  serie: SerieOlympus & {
    summary: string | null;
    genres: string[];
    team: string;
    rating?: number | null;
  };
  chapters: CapituloOlympus[];
}> {
  let slugEfectivo = slug;
  let d: Record<string, unknown>;

  try {
    const sDetalle = await traerJson<{ data: Record<string, unknown> }>(
      `${OLYMPUS_WEB}/api/series/${encodeURIComponent(slug)}`
    );
    d = sDetalle.data;
  } catch (err) {
    // Si da 404, buscar alias en el listado de Olympus
    const indice = await obtenerIndiceSeriesNativo().catch(() => []);
    const candidata = aliasOlympus(slug, indice, tipo);
    if (!candidata) throw err;
    slugEfectivo = candidata.slug;
    const sDetalle = await traerJson<{ data: Record<string, unknown> }>(
      `${OLYMPUS_WEB}/api/series/${encodeURIComponent(slugEfectivo)}`
    );
    d = sDetalle.data;
  }

  const serie = {
    id: Number(d.id),
    slug: String(d.slug ?? slugEfectivo),
    title: String(d.name ?? ""),
    cover_url: typeof d.cover === "string" ? portadaOlympusVigente(d.cover) : null,
    status:
      d.status && typeof d.status === "object"
        ? String((d.status as Record<string, unknown>).name ?? "")
        : null,
    chapter_count: typeof d.chapter_count === "number" ? d.chapter_count : null,
    type: String(d.type || tipo || "comic"),
    url_original: `${OLYMPUS_WEB}/series/${d.type || tipo || "comic"}-${d.slug ?? slugEfectivo}`,
    summary: typeof d.summary === "string" ? d.summary : null,
    genres: Array.isArray(d.genres)
      ? d.genres
          .filter((g): g is Record<string, unknown> => typeof g === "object" && g !== null)
          .map((g) => String(g.name ?? ""))
      : [],
    team:
      d.team && typeof d.team === "object"
        ? String((d.team as Record<string, unknown>).name ?? "Olympus Scanlation")
        : "Olympus Scanlation",
    rating: typeof d.rating === "number" ? d.rating : null,
  };

  const chapters = await obtenerCapitulosSerieNativo(serie.slug, fresco);

  return { serie, chapters };
}

/** Consulta de páginas de un capítulo mediante el puente nativo. */
export async function capituloNativoDirecto(
  id: number,
  slug: string,
  tipo: string = "comic",
  nombreCapitulo?: string,
  soloDirecto = false
): Promise<CapituloDataOlympus> {
  const slugLimpio = slug.replace(/^(comic|novel)-/, "").trim();
  let slugVigente = slugLimpio;

  const pedirPorNombre = async (slugObjetivo: string, numCap: string) => {
    const tipoParam = tipo === "novel" ? "novel" : "comic";
    const url = `${OLYMPUS_WEB}/api/capitulo/${encodeURIComponent(slugObjetivo)}/${encodeURIComponent(numCap)}?type=${tipoParam}`;
    const r = fuenteNativaDisponible() ? await traerJson<Record<string, unknown>>(url)
      : await fetch(url, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(25000) })
          .then(async res => {
            if (!res.ok) throw new Error("Olympus no permitió la descarga directa.");
            return res.json() as Promise<Record<string, unknown>>;
          });
    const d = (r.data ?? r) as Record<string, unknown>;
    const ch = d.chapter as Record<string, unknown> | undefined;
    if (ch && Array.isArray(ch.pages) && ch.pages.length > 0) {
      const rawPages = ch.pages;
      if (soloDirecto && rawPages.some(p => typeof p !== "string" || !p.startsWith("http"))) {
        throw new Error("Olympus entregó un capítulo incompleto");
      }
      const prev = d.prev_chapter as Record<string, unknown> | null;
      const next = d.next_chapter as Record<string, unknown> | null;
      const comic = d.comic as Record<string, unknown> | null;
      return {
        id: Number(ch.id),
        name: String(ch.name ?? numCap),
        title: typeof ch.title === "string" ? ch.title : null,
        pages: rawPages.filter((u): u is string => typeof u === "string" && u.startsWith("http")),
        prev: prev ? { id: Number(prev.id), name: String(prev.name ?? "") } : null,
        next: next ? { id: Number(next.id), name: String(next.name ?? "") } : null,
        url_original: `${OLYMPUS_WEB}/series/${tipo === "novel" ? "novela" : tipo}-${slugObjetivo}/capitulo/${encodeURIComponent(numCap)}`,
        slug: comic?.slug ? String(comic.slug) : slugObjetivo,
      };
    }
    return null;
  };

  // Al descargar o anticipar nunca descargar índices completos ni intentar resolver alias.
  if (soloDirecto) {
    const cap = slugLimpio && nombreCapitulo && await pedirPorNombre(slugLimpio, nombreCapitulo);
    if (!cap || cap.id !== id || !cap.pages.length) throw new Error("Olympus no entregó el capítulo solicitado");
    return cap;
  }

  // 1. Si tenemos el nombre del capítulo directamente (pasado por parámetro o enlace)
  if (slugLimpio && nombreCapitulo?.trim()) {
    try {
      const cap = await pedirPorNombre(slugLimpio, nombreCapitulo.trim());
      if (cap) return cap;
    } catch {
      // Intentar resolver alias si el slug previo cambió
      try {
        const indice = await obtenerIndiceSeriesNativo().catch(() => []);
        const candidata = aliasOlympus(slugLimpio, indice, tipo);
        if (candidata) {
          slugVigente = candidata.slug;
          const cap = await pedirPorNombre(slugVigente, nombreCapitulo.trim());
          if (cap) return cap;
        }
      } catch {}
    }
  }

  // 2. Si no tenemos el nombre o falló, buscar el capítulo por ID en la lista completa
  if (slugLimpio) {
    try {
      let lista = await obtenerCapitulosSerieNativo(slugVigente).catch(() => null);
      if (!lista || !lista.some((c) => c.id === id)) {
        const indice = await obtenerIndiceSeriesNativo().catch(() => []);
        const candidata = aliasOlympus(slugLimpio, indice, tipo);
        if (candidata) {
          slugVigente = candidata.slug;
          lista = await obtenerCapitulosSerieNativo(slugVigente).catch(() => null);
        }
      }

      const cEncontrado = lista?.find((c) => c.id === id);
      if (cEncontrado?.name) {
        const cap = await pedirPorNombre(slugVigente, cEncontrado.name.trim());
        if (cap) return cap;
      }
    } catch {}
  }

  // 3. Respaldo por ID
  const r = await traerJson<Record<string, unknown>>(
    `${OLYMPUS_WEB}/api/capitulo/${tipo}-${encodeURIComponent(slugVigente || "serie")}/${id}`
  );
  const d = (r.data ?? r) as Record<string, unknown>;
  const ch = d.chapter as Record<string, unknown> | undefined;
  if (!ch) throw new Error("Olympus no devolvió el capítulo");

  const rawPages = Array.isArray(ch.pages) ? ch.pages : [];
  const prev = d.prev_chapter as Record<string, unknown> | null;
  const next = d.next_chapter as Record<string, unknown> | null;
  const comic = d.comic as Record<string, unknown> | null;
  return {
    id: Number(ch.id),
    name: String(ch.name ?? ""),
    title: typeof ch.title === "string" ? ch.title : null,
    pages: rawPages.filter((u): u is string => typeof u === "string" && u.startsWith("http")),
    prev: prev ? { id: Number(prev.id), name: String(prev.name ?? "") } : null,
    next: next ? { id: Number(next.id), name: String(next.name ?? "") } : null,
    url_original: `${OLYMPUS_WEB}/series/${tipo === "novel" ? "novela" : tipo}-${comic?.slug || slugVigente}/capitulo/${encodeURIComponent(String(ch.name ?? "").trim())}`,
    slug: comic?.slug ? String(comic.slug) : slugVigente,
  };
}

/**
 * Consulta del catálogo con fallback transparente:
 * Las apps piden los listados simples desde el dispositivo. Para los dos
 * órdenes que requieren todo el catálogo se prefiere el índice del servidor.
 */
export async function pedirCatalogoOlympus(
  page: number,
  filtros: FiltrosOlympus,
  fresco = false,
  signal?: AbortSignal
): Promise<{
  series: SerieOlympus[];
  page: number;
  last_page: number;
  total: number;
}> {
  const params = new URLSearchParams({ page: String(page) });
  if (filtros.orden) params.set("orden", filtros.orden);
  if (filtros.q?.trim()) params.set("q", filtros.q.trim());
  if (filtros.genero) params.set("genero", String(filtros.genero));
  if (filtros.estado) params.set("estado", String(filtros.estado));
  if (filtros.tipo) params.set("tipo", filtros.tipo);

  const nativo = fuenteNativaDisponible();
  const directo = nativo && (!filtros.q || (!filtros.estado && !filtros.genero)) && filtros.orden !== "vistas" && filtros.orden !== "capitulos" &&
    (filtros.orden !== "populares" || (!filtros.genero && !filtros.estado && !filtros.tipo));
  if (directo) {
    try {
      return await catalogoNativoDirecto(page, filtros);
    } catch (err) {
      if (signal?.aborted || err instanceof DesafioPendiente) throw err;
      // Una app antigua puede no reconocer el dominio. Conservar el recorrido web.
    }
  }

  try {
    const res = await fetch(`/api/externo/olympus/series?${params.toString()}`, {
      cache: fresco ? "no-store" : "default",
      signal,
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.series)) return data;
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  if (nativo && !directo && !signal?.aborted) return catalogoNativoDirecto(page, filtros);

  throw new Error("No se pudo conectar con el catálogo de Olympus");
}

/** Las apps consultan primero desde el dispositivo. La web respalda las fichas, nunca las descargas. */
export async function pedirSerieOlympus(
  slug: string,
  fresco = false,
  signal?: AbortSignal,
  tipo?: string
): Promise<{
  serie: SerieOlympus & {
    summary: string | null;
    genres: string[];
    team: string;
    rating?: number | null;
  };
  chapters: CapituloOlympus[];
}> {
  if (fuenteNativaDisponible()) {
    try {
      return await serieNativaDirecta(slug, tipo, fresco);
    } catch (err) {
      if (signal?.aborted || err instanceof DesafioPendiente) throw err;
    }
  }
  try {
    const res = await fetch(
      `/api/externo/olympus/series/${encodeURIComponent(slug)}${fresco ? "?fresco=1" : ""}`,
      {
        cache: fresco ? "no-store" : "default",
        signal,
      }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.serie) return data;
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  throw new Error("No se pudo cargar la serie de Olympus");
}

/**
 * Consulta de páginas de un capítulo con fallback transparente:
 * 1. Intenta la API de MangaTotal en Vercel.
 * 2. Si falla y la app tiene puente nativo, consulta directo a Olympus.
 */
export async function pedirCapituloOlympus(
  id: number,
  slug: string,
  tipo: string = "comic",
  signal?: AbortSignal,
  cap?: string
): Promise<CapituloDataOlympus> {
  const qs = new URLSearchParams({
    tipo,
    ...(slug ? { slug } : {}),
    ...(cap ? { cap } : {}),
  });

  try {
    const res = await fetch(`/api/externo/olympus/capitulo/${id}?${qs.toString()}`, { signal });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.pages) && data.pages.length > 0) {
        // Contrastar una lista muy corta con el origen, sin mezclar capítulos
        // ni perder la versión disponible si falla la consulta del teléfono.
        if (data.pages.length <= 3 && fuenteNativaDisponible() && slug && !signal?.aborted) {
          const directo = await capituloNativoDirecto(id, slug, tipo, cap || data.name, true).catch(() => null);
          if (directo && directo.pages.length > data.pages.length) return directo;
        }
        return data;
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  if (fuenteNativaDisponible()) {
    try {
      return await capituloNativoDirecto(id, slug, tipo, cap);
    } catch (err) {
      if (err instanceof DesafioPendiente) throw err;
      throw err;
    }
  }

  throw new Error("No se pudo cargar el capítulo de Olympus");
}
