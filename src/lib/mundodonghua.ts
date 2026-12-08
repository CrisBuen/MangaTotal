/**
 * Adaptador de MundoDonghua (animes y animaciones chinas - Donghua).
 *
 * Sigue el mismo contrato de JKAnime y TioAnime:
 * - Catálogo público (/lista-donghuas, /lista-donghuas-emision, etc.) y búsqueda (/busquedas/{q}).
 * - Ficha (/donghua/{slug}) con sinopsis, portada, géneros y lista de episodios.
 * - Reproductor (/ver/{slug}/{episodio}) extrayendo los iframes oficiales de VOE, Filemoon,
 *   VidHide y StreamWish mediante desempaquetado de scripts de Dean Edwards.
 * - Sin descargar ni retransmitir video en Vercel para preservar cuotas de CPU.
 * - Reproductores oficiales cargados directamente desde el navegador.
 */

export const MUNDODONGHUA_NOMBRE = "MundoDonghua";
export const MUNDODONGHUA_WEB = "https://www.mundodonghua.com";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 MangaTotal/1.0";
const EPISODIOS_POR_PAGINA = 30;

export interface SerieMundodonghua {
  slug: string;
  title: string;
  cover_url: string | null;
  type: string | null;
  status: string | null;
  url_original: string;
}

export interface EpisodioMundodonghua {
  id: string;
  number: string;
  title: string;
  image_url: string | null;
  published_at: string | null;
}

export interface FichaMundodonghua {
  id: string;
  slug: string;
  title: string;
  alternative_title: string | null;
  description: string | null;
  cover_url: string | null;
  type: string | null;
  status: string | null;
  genres: string[];
  total_episodes: number;
  episodes: EpisodioMundodonghua[];
  page: number;
  last_page: number;
  url_original: string;
}

export interface FuenteEpisodioMundodonghua {
  id: "vg" | "voe" | "filemoon" | "vidhide" | "streamwish";
  label: "VG" | "VOE" | "Filemoon" | "VidHide" | "StreamWish";
  kind: "embed";
  unavailable?: boolean;
}

export interface ReproduccionMundodonghua {
  external_id: string;
  slug: string;
  series_title: string;
  cover_url: string | null;
  total_episodes: number;
  episode_id: string;
  episode_number: string;
  episode_title: string;
  poster_url: string | null;
  sources: FuenteEpisodioMundodonghua[];
  selected_source: string;
  aviso?: string | null;
  playback: { kind: "embed"; url: string };
  url_original: string;
}

export interface FiltrosMundodonghua {
  q?: string;
  page?: number;
  status?: string; // "emision" | "finalizados" | "recopilados" | "todos"
  genero?: string;
}

export class ErrorMundodonghua extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export const GENEROS_MUNDODONGHUA: [string, string][] = [
  ["Acción", "Acción"],
  ["Artes Marciales", "Artes Marciales"],
  ["Aventura", "Aventura"],
  ["Ciencia Ficción", "Ciencia Ficción"],
  ["Comedia", "Comedia"],
  ["Cultivación", "Cultivación"],
  ["Demonios", "Demonios"],
  ["Drama", "Drama"],
  ["Fantasía", "Fantasía"],
  ["Harem", "Harem"],
  ["Histórico", "Histórico"],
  ["Magia", "Magia"],
  ["Misterio", "Misterio"],
  ["Reencarnación", "Reencarnación"],
  ["Romance", "Romance"],
  ["Sobrenatural", "Sobrenatural"],
  ["Viaje en el Tiempo", "Viaje en el Tiempo"],
];

function urlAbsoluta(rutaOUrl: string): string {
  if (!rutaOUrl) return "";
  if (rutaOUrl.startsWith("http://") || rutaOUrl.startsWith("https://")) {
    return rutaOUrl;
  }
  return `${MUNDODONGHUA_WEB}${rutaOUrl.startsWith("/") ? "" : "/"}${rutaOUrl}`;
}

/** Limpia entidades HTML frecuentes (&#039;, &quot;, &amp;, etc.). */
export function decodificarEntidades(texto: string): string {
  if (!texto) return "";
  return texto
    .replace(/&#0*39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCharCode(Number(dec));
      } catch {
        return "";
      }
    });
}

function codificarRadixPacker(valor: number, radix: number): string {
  const prefijo = valor < radix ? "" : codificarRadixPacker(Math.floor(valor / radix), radix);
  const resto = valor % radix;
  return prefijo + (resto > 35 ? String.fromCharCode(resto + 29) : resto.toString(36));
}

/**
 * Desempaqueta bloques protegidos con el compresor Dean Edwards Packer
 * (tanto el formato con `,0,{})` de MundoDonghua como el sin cola de VidHide/StreamWish)
 * mediante sustitución pura de tokens, sin ejecutar JavaScript remoto.
 */
export function desempaquetarDeanEdwards(texto: string): string[] {
  const bloques: string[] = [];
  const regex =
    /eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*[rd]\s*\)\s*\{[\s\S]*?\}\s*\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])((?:\\.|(?!\5)[^\\])*)\5\.split\s*\(\s*['"]\|['"]\s*\)\s*(?:,\s*0\s*,\s*\{\s*\}\s*)?\)\s*\)/g;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(texto)) !== null) {
    try {
      let payload = match[2]
        .replace(/\\n/g, "\n")
        .replace(/\\r/g, "\r")
        .replace(/\\([\\'"])/g, "$1");
      const radix = Number(match[3]);
      const count = Number(match[4]);
      const diccionario = match[6]
        .replace(/\\([\\'"])/g, "$1")
        .split("|");
      if (!Number.isFinite(radix) || radix < 2 || radix > 62 || !Number.isFinite(count) || count > 20_000) {
        continue;
      }

      const mapa = new Map<string, string>();
      for (let i = 0; i < count; i += 1) {
        const palabra = diccionario[i];
        if (palabra) {
          mapa.set(codificarRadixPacker(i, radix), palabra);
        }
      }

      payload = payload.replace(/\b[0-9a-zA-Z_]+\b/g, (token) => mapa.get(token) ?? token);
      bloques.push(payload);
    } catch {
      // Si un bloque individual falla al desempaquetarse se ignora para no cortar los demás.
    }
  }
  return bloques;
}

/**
 * Consulta el catálogo público de MundoDonghua.
 */
export async function catalogoMundodonghua(
  filtros: FiltrosMundodonghua = {},
  fresco = false
): Promise<{
  series: SerieMundodonghua[];
  page: number;
  lastPage: number;
  total: number | null;
}> {
  const page = Math.max(1, Math.floor(Number(filtros.page) || 1));
  const query = filtros.q?.trim() || "";
  const genero = filtros.genero?.trim() || "";
  const status = filtros.status?.trim() || "";

  let urlRemota = "";
  if (query) {
    // La búsqueda oficial de MundoDonghua se procesa por ruta /busquedas/{texto}
    urlRemota = `${MUNDODONGHUA_WEB}/busquedas/${encodeURIComponent(query)}`;
  } else if (genero) {
    // Filtrado por género oficial /genero/{genero}
    urlRemota = `${MUNDODONGHUA_WEB}/genero/${encodeURIComponent(genero)}`;
  } else if (status === "emision") {
    urlRemota =
      page > 1
        ? `${MUNDODONGHUA_WEB}/lista-donghuas-emision/${page}`
        : `${MUNDODONGHUA_WEB}/lista-donghuas-emision`;
  } else if (status === "finalizados") {
    urlRemota =
      page > 1
        ? `${MUNDODONGHUA_WEB}/lista-donghuas-finalizados/${page}`
        : `${MUNDODONGHUA_WEB}/lista-donghuas-finalizados`;
  } else if (status === "recopilados") {
    urlRemota =
      page > 1
        ? `${MUNDODONGHUA_WEB}/lista-donghuas-recopilados/${page}`
        : `${MUNDODONGHUA_WEB}/lista-donghuas-recopilados`;
  } else {
    urlRemota =
      page > 1
        ? `${MUNDODONGHUA_WEB}/lista-donghuas/${page}`
        : `${MUNDODONGHUA_WEB}/lista-donghuas`;
  }

  const res = await fetch(urlRemota, {
    headers: { "User-Agent": UA },
    cache: fresco ? "no-store" : "default",
    next: fresco ? undefined : { revalidate: 300 },
  });

  if (!res.ok) {
    throw new ErrorMundodonghua(
      `MundoDonghua respondió ${res.status}`,
      res.status === 404 ? 404 : 502
    );
  }

  const html = await res.text();

  // Extracción de tarjetas .md-card
  const series: SerieMundodonghua[] = [];
  const cardRegex =
    /<div class="md-card">[\s\S]*?<a[^>]*href=["'](?:https?:\/\/www\.mundodonghua\.com)?\/donghua\/([a-zA-Z0-9-]+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/div>/gi;

  let match: RegExpExecArray | null;
  const slugsVistos = new Set<string>();

  while ((match = cardRegex.exec(html)) !== null) {
    const slug = match[1];
    if (slugsVistos.has(slug)) continue;
    slugsVistos.add(slug);

    const cuerpo = match[2];
    const imgMatch = cuerpo.match(/<img[^>]*src=["']([^"']+)["']/i);
    const titleMatch =
      cuerpo.match(/<h[1-6][^>]*class=["'][^"']*md-card-title[^"']*["'][^>]*>([^<]+)<\/h[1-6]>/i) ||
      cuerpo.match(/<img[^>]*alt=["']([^"']+)["']/i);
    const badgeMatch = cuerpo.match(/<span[^>]*class=["'][^"']*md-card-badge[^"']*["'][^>]*>([^<]+)<\/span>/i);

    const title = titleMatch ? decodificarEntidades(titleMatch[1].trim()) : slug;
    const cover_url = imgMatch ? urlAbsoluta(imgMatch[1]) : null;
    const type = badgeMatch ? badgeMatch[1].trim() : "Donghua";

    series.push({
      slug,
      title,
      cover_url,
      type,
      status: null,
      url_original: `${MUNDODONGHUA_WEB}/donghua/${slug}`,
    });
  }

  // Si fue búsqueda o género y hay muchas tarjetas, paginamos en memoria si la página remota no ofrece paginador
  let lastPage = 1;
  const paginadorMatch = html.match(/<nav class="md-pagination">([\s\S]*?)<\/nav>/i);
  if (paginadorMatch) {
    const nums = [...paginadorMatch[1].matchAll(/\/(\d+)["']/g)].map((m) => Number(m[1]));
    if (nums.length > 0) {
      lastPage = Math.max(1, ...nums);
    }
  }

  // Para búsquedas o filtros que traen toda la lista de golpe, paginamos en bloques de 24
  let seriesPaginadas = series;
  if (!paginadorMatch && series.length > 24) {
    lastPage = Math.ceil(series.length / 24);
    const inicio = (page - 1) * 24;
    seriesPaginadas = series.slice(inicio, inicio + 24);
  }

  return {
    series: seriesPaginadas,
    page,
    lastPage,
    total: series.length,
  };
}

/**
 * Obtiene la ficha completa de un donghua y su listado de episodios.
 */
export async function fichaMundodonghua(
  slug: string,
  page = 1
): Promise<FichaMundodonghua> {
  const limpio = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(limpio)) {
    throw new ErrorMundodonghua("Identificador de donghua inválido", 400);
  }

  const url = `${MUNDODONGHUA_WEB}/donghua/${limpio}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    next: { revalidate: 600 },
  });

  if (res.status === 404) {
    throw new ErrorMundodonghua("Donghua no encontrado en MundoDonghua", 404);
  }
  if (!res.ok) {
    throw new ErrorMundodonghua(`MundoDonghua respondió ${res.status}`, 502);
  }

  const html = await res.text();

  // Título
  const titleMatch =
    html.match(/<h1[^>]*class=["'][^"']*md-detail-title[^"']*["'][^>]*>([^<]+)<\/h1>/i) ||
    html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
  const title = titleMatch ? decodificarEntidades(titleMatch[1].trim()) : limpio;

  // Portada
  const posterMatch =
    html.match(/<div class="md-detail-poster">[\s\S]*?<img[^>]*src=["']([^"']+)["']/i) ||
    html.match(/<img[^>]*src=["']([^"']+)["'][^>]*alt=["'][^"']*["']/i);
  const cover_url = posterMatch ? urlAbsoluta(posterMatch[1]) : null;

  // Sinopsis
  const synMatch = html.match(/<p class="md-detail-synopsis">([\s\S]*?)<\/p>/i);
  const description = synMatch
    ? decodificarEntidades(
        synMatch[1]
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<[^>]+>/g, "")
          .trim()
      )
    : null;

  // Estado y tipo
  const emisionMatch = html.match(/<span class="md-emision-badge"[^>]*>([^<]+)<\/span>/i);
  const status = emisionMatch ? emisionMatch[1].trim() : "En Emisión";

  const typeMatch = html.match(/<span class="md-card-badge[^"]*">([^<]+)<\/span>/i);
  const type = typeMatch ? typeMatch[1].trim() : "Donghua";

  // Géneros
  const genres: string[] = [];
  const genreMatches = [
    ...html.matchAll(/<a[^>]*class=["'][^"']*md-genre-tag[^"']*["'][^>]*>([^<]+)<\/a>/gi),
  ];
  for (const g of genreMatches) {
    const nombre = g[1].trim();
    if (nombre && !genres.includes(nombre)) {
      genres.push(nombre);
    }
  }

  // Lista de episodios
  // Formato: <li class="md-episode-item" data-ep="165"><a href="/ver/renegade-immortal/165" class="md-ep-link">...
  const allEpisodes: EpisodioMundodonghua[] = [];
  const epRegex =
    /<li[^>]*class=["'][^"']*md-episode-item[^"']*["'][^>]*data-ep=["']([^"']+)["'][\s\S]*?<a[^>]*href=["']([^"']+)["'][\s\S]*?<img[^>]*src=["']([^"']+)["'][\s\S]*?<h[1-6][^>]*>([^<]+)<\/h[1-6]>/gi;

  let epMatch: RegExpExecArray | null;
  const epsVistos = new Set<string>();

  while ((epMatch = epRegex.exec(html)) !== null) {
    const num = epMatch[1].trim();
    if (epsVistos.has(num)) continue;
    epsVistos.add(num);

    const href = epMatch[2].trim();
    const imgSrc = epMatch[3].trim();
    const epTitle = epMatch[4].trim();

    allEpisodes.push({
      id: num,
      number: num,
      title: epTitle || `Episodio ${num}`,
      image_url: imgSrc ? urlAbsoluta(imgSrc) : null,
      published_at: null,
    });
  }

  // Si la regex estricta no encontró episodios, probamos búsqueda flexible de enlaces /ver/{slug}/{num}
  if (allEpisodes.length === 0) {
    const simpleEpRegex =
      /href=["'](?:https?:\/\/www\.mundodonghua\.com)?\/ver\/[a-zA-Z0-9-]+\/(\d+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = simpleEpRegex.exec(html)) !== null) {
      const num = sMatch[1];
      if (epsVistos.has(num)) continue;
      epsVistos.add(num);

      const epTitle = sMatch[2].replace(/<[^>]+>/g, " ").trim();
      allEpisodes.push({
        id: num,
        number: num,
        title: epTitle || `Episodio ${num}`,
        image_url: cover_url,
        published_at: null,
      });
    }
  }

  // Orden descendente por número de episodio (más reciente primero, similar a TioAnime)
  allEpisodes.sort((a, b) => Number(b.number) - Number(a.number));

  const total = allEpisodes.length;
  const last_page = Math.max(1, Math.ceil(total / EPISODIOS_POR_PAGINA));
  const currentPage = Math.min(Math.max(1, page), last_page);
  const inicio = (currentPage - 1) * EPISODIOS_POR_PAGINA;
  const paginados = allEpisodes.slice(inicio, inicio + EPISODIOS_POR_PAGINA);

  return {
    id: limpio,
    slug: limpio,
    title,
    alternative_title: null,
    description,
    cover_url,
    type,
    status,
    genres,
    total_episodes: total,
    episodes: paginados,
    page: currentPage,
    last_page,
    url_original: url,
  };
}

/**
 * Resuelve la reproducción oficial de un episodio de MundoDonghua.
 * Desempaqueta los scripts de Dean Edwards y extrae los servidores permitidos (VOE, Filemoon, VidHide, StreamWish).
 */
interface ServidorMundodonghuaInterno {
  id: FuenteEpisodioMundodonghua["id"];
  label: FuenteEpisodioMundodonghua["label"];
  url: string;
}

/**
 * Comprueba la disponibilidad real de un embed remoto sin descargar video:
 * - Descarta respuestas 404/410 y páginas HTTP 200 de VidHide/StreamWish con
 *   aviso de archivo eliminado/expirado.
 * - En VidHide (morencius) y StreamWish (embedwish), verifica las cabeceras del
 *   manifiesto que carga JWPlayer (hls4 || hls3 || hls2) para detectar CDNs
 *   caídos o con timeout antes de mostrar un reproductor congelado en 0s.
 * - Marca Filemoon (bysekoze.com) como no disponible para incrustación externa
 *   por la restricción de dominio del propietario.
 */
async function embedRemotoDisponible(servidor: ServidorMundodonghuaInterno): Promise<boolean | null> {
  if (servidor.id === "filemoon") {
    return false;
  }

  try {
    const res = await fetch(servidor.url, {
      method: "GET",
      headers: { "User-Agent": UA },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(2200),
    });
    if (res.status >= 400) {
      void res.body?.cancel();
      return res.status === 404 || res.status === 410 ? false : null;
    }

    const html = (await res.text()).slice(0, 32_768);
    if (
      /file is no longer available|expired or has been deleted|file not found|404 - not found|no encontrado|solo permite que su reproductor se incruste/i.test(
        html
      )
    ) {
      return false;
    }

    if (servidor.id === "vidhide" || servidor.id === "streamwish") {
      const bloques = desempaquetarDeanEdwards(html);
      const combinado = bloques.join("\n");
      const hls4 = /"hls4"\s*:\s*"([^"]+)"/i.exec(combinado)?.[1];
      const hls3 = /"hls3"\s*:\s*"([^"]+)"/i.exec(combinado)?.[1];
      const hls2 = /"hls2"\s*:\s*"([^"]+)"/i.exec(combinado)?.[1];
      // JWPlayer usa `links.hls4 || links.hls3 || links.hls2`; StreamWish suele
      // publicar hls4 como ruta relativa (/stream/.../master.m3u8) sobre su propio origen.
      const streamCruda = hls4 || hls3 || hls2;
      if (streamCruda) {
        try {
          const streamUrl = new URL(streamCruda, servidor.url).toString();
          const streamRes = await fetch(streamUrl, {
            method: "GET",
            headers: { "User-Agent": UA, Referer: servidor.url },
            redirect: "follow",
            cache: "no-store",
            signal: AbortSignal.timeout(1800),
          });
          void streamRes.body?.cancel();
          if (streamRes.status >= 400) return null;
        } catch {
          return null;
        }
      }
    }

    return true;
  } catch {
    return null;
  }
}

export async function reproduccionMundodonghua(
  slug: string,
  episode: string,
  sourceId?: string | null
): Promise<ReproduccionMundodonghua> {
  const limpioSlug = slug.trim().toLowerCase();
  const limpioEp = episode.trim();

  if (!/^[a-z0-9-]+$/.test(limpioSlug) || !/^\d+$/.test(limpioEp)) {
    throw new ErrorMundodonghua("Parámetros de reproducción inválidos", 400);
  }

  const url = `${MUNDODONGHUA_WEB}/ver/${limpioSlug}/${limpioEp}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    cache: "no-store",
  });

  if (res.status === 404) {
    throw new ErrorMundodonghua("Episodio no encontrado en MundoDonghua", 404);
  }
  if (!res.ok) {
    throw new ErrorMundodonghua(`MundoDonghua respondió ${res.status}`, 502);
  }

  const html = await res.text();

  // Título de la serie y episodio
  const titleMatch =
    html.match(/<h1[^>]*class=["'][^"']*md-player-episode-title[^"']*["'][^>]*>([^<]+)<\/h1>/i) ||
    html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
  const episode_title = titleMatch ? decodificarEntidades(titleMatch[1].trim()) : `Episodio ${limpioEp}`;

  const seriesLinkMatch = html.match(/<a[^>]*class=["'][^"']*md-player-back[^"']*["'][^>]*>[\s\S]*?<span>([^<]+)<\/span>/i);
  const series_title = seriesLinkMatch ? decodificarEntidades(seriesLinkMatch[1].trim()) : limpioSlug;

  // Desempaquetado de scripts para extraer reproductores si se usan funciones dinámicas
  const bloquesDesempaquetados = desempaquetarDeanEdwards(html);

  // Mapeo de servidores soportados
  const servidoresEncontrados: ServidorMundodonghuaInterno[] = [];

  // Analizamos tanto el HTML directo como los bloques de código desempaquetados
  const textosParaAnalizar = [html, ...bloquesDesempaquetados];

  const agregarServidor = (
    id: FuenteEpisodioMundodonghua["id"],
    label: FuenteEpisodioMundodonghua["label"],
    urlCruda: string
  ) => {
    if (servidoresEncontrados.some((s) => s.id === id)) return;
    try {
      const parsed = new URL(urlCruda);
      if (parsed.protocol !== "https:") return;
      if (parsed.hostname.toLowerCase().includes("mundodonghua.com")) return;
      servidoresEncontrados.push({ id, label, url: parsed.toString() });
    } catch {
      // URL malformada; se ignora sin romper los demás servidores
    }
  };

  for (const texto of textosParaAnalizar) {
    const vg = texto.match(/https:\/\/vgembed\.com\/e\/[a-zA-Z0-9_-]+/i);
    if (vg) agregarServidor("vg", "VG", vg[0]);

    // VOE
    const voeMatch = texto.match(/https:\/\/(?:[a-zA-Z0-9-]+\.)?voe\.sx\/e\/[a-zA-Z0-9_-]+/i);
    if (voeMatch) {
      agregarServidor("voe", "VOE", voeMatch[0]);
    }

    // Filemoon (bysekoze.com o filemoon.sx/to)
    const fmoonMatch =
      texto.match(/https:\/\/(?:[a-zA-Z0-9-]+\.)?bysekoze\.com\/e\/[a-zA-Z0-9_-]+/i) ||
      texto.match(/https:\/\/(?:[a-zA-Z0-9-]+\.)?filemoon\.[a-z]{2,6}\/e\/[a-zA-Z0-9_-]+/i);
    if (fmoonMatch) {
      agregarServidor("filemoon", "Filemoon", fmoonMatch[0]);
    }

    // VidHide (morencius.com — espejo actual de MundoDonghua — o vidhide*.*)
    const vhideMatch =
      texto.match(/https:\/\/(?:[a-zA-Z0-9-]+\.)?morencius\.com\/(?:embed|e|v)\/[a-zA-Z0-9_-]+/i) ||
      texto.match(/https:\/\/(?:[a-zA-Z0-9-]+\.)?vidhide[a-z0-9-]*\.[a-z]{2,6}\/(?:v|e|embed)\/[a-zA-Z0-9_-]+/i);
    if (vhideMatch) {
      agregarServidor("vidhide", "VidHide", vhideMatch[0]);
    }

    // StreamWish (embedwish.com, streamwish.* o hgcloud.to)
    const swishMatch =
      texto.match(/https:\/\/(?:[a-zA-Z0-9-]+\.)?embedwish\.com\/e\/[a-zA-Z0-9_-]+/i) ||
      texto.match(/https:\/\/(?:[a-zA-Z0-9-]+\.)?streamwish\.[a-z]{2,6}\/e\/[a-zA-Z0-9_-]+/i) ||
      texto.match(/https:\/\/(?:[a-zA-Z0-9-]+\.)?hgcloud\.to\/e\/[a-zA-Z0-9_-]+/i);
    if (swishMatch) {
      agregarServidor("streamwish", "StreamWish", swishMatch[0]);
    }
  }

  if (servidoresEncontrados.length === 0) {
    throw new ErrorMundodonghua("No se encontraron servidores de video compatibles para este episodio", 502);
  }

  // Prioridad por defecto: VOE > StreamWish > VidHide > Filemoon, ordenando primero
  // los que pasaron la comprobación de disponibilidad en origen.
  const prioridad: FuenteEpisodioMundodonghua["id"][] = ["voe", "vg", "streamwish", "vidhide", "filemoon"];
  servidoresEncontrados.sort((a, b) => prioridad.indexOf(a.id) - prioridad.indexOf(b.id));

  const estados = await Promise.all(servidoresEncontrados.map((s) => embedRemotoDisponible(s)));
  const disponiblesMap = new Map<string, boolean | null>(
    servidoresEncontrados.map((s, idx) => [s.id, estados[idx]])
  );

  const ordenEstado = (estado: boolean | null | undefined) => estado === true ? 0 : estado === false ? 2 : 1;
  const ordenados = [...servidoresEncontrados].sort((a, b) => {
    const da = ordenEstado(disponiblesMap.get(a.id));
    const db = ordenEstado(disponiblesMap.get(b.id));
    if (da !== db) return da - db;
    return prioridad.indexOf(a.id) - prioridad.indexOf(b.id);
  });

  const seleccionada =
    (sourceId && ordenados.find((s) => s.id === sourceId)) ||
    ordenados[0];

  const hayAlgunDisponible = ordenados.some((s) => disponiblesMap.get(s.id) !== false);
  const seleccionadaDisponible = disponiblesMap.get(seleccionada.id) !== false;
  const aviso = !hayAlgunDisponible
    ? "Los reproductores publicados para este episodio no están disponibles. Podés abrir el episodio en MundoDonghua."
    : !seleccionadaDisponible
      ? seleccionada.id === "filemoon"
        ? "Filemoon restringe su reproducción fuera de MundoDonghua. Elegí otro servidor disponible en la barra inferior."
        : `${seleccionada.label} no respondió en su servidor de origen para este episodio. Probá otro servidor de la barra inferior.`
      : null;

  const sources: FuenteEpisodioMundodonghua[] = ordenados.map((s) => ({
    id: s.id,
    label: s.label,
    kind: "embed",
    unavailable: disponiblesMap.get(s.id) === false,
  }));

  return {
    external_id: limpioSlug,
    slug: limpioSlug,
    series_title,
    cover_url: null,
    total_episodes: 0,
    episode_id: limpioEp,
    episode_number: limpioEp,
    episode_title,
    poster_url: null,
    sources,
    selected_source: seleccionada.id,
    aviso,
    playback: {
      kind: "embed",
      // Todos los reproductores se sirven directamente desde su proveedor remoto
      // sin pasar tráfico de video ni envoltorios HTML por Vercel o R2.
      url: seleccionada.url,
    },
    url_original: url,
  };
}

/** Comprueba si el donghua está clasificado como adulto (por defecto falso para animación china pública). */
export async function esAdultoMundodonghua(_slug: string): Promise<boolean> {
  return false;
}
