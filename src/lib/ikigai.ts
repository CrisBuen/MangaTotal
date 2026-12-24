/**
 * Ikigai Mangas — integrada con su permiso.
 *
 * Igual que ZonaTMO, su servidor no acepta peticiones de centros de datos,
 * así que se lee desde el dispositivo de cada persona (ver el puente
 * nativo en src/lib/fuenteNativa.ts).
 *
 * Su sitio tiene dos particularidades propias:
 *  · Los capítulos viven en OTRO dominio: /capitulo/<id> redirige a su
 *    visor. El puente sigue la redirección solo.
 *  · El visor está hecho con Qwik: las páginas del capítulo no son <img>,
 *    están en el atributo `q:key` de cada bloque.
 *
 * ⚠️ SI CAMBIAN DE DOMINIO: ver CAMBIO-DE-DOMINIO-IKIGAI.txt en la raíz.
 */
import {
  enviarJsonNativo,
  fuenteNativaDisponible,
  traerDocumento,
  traerTexto,
} from "./fuenteNativa";
import { isPlayStoreApp } from "./appVersion";
import { recuperarIdIkigai } from "./referenciasLectura";
import { cargarConCacheAndroid, guardarCacheAndroid } from "./androidCache";
import { adultoDelEstadoIkigai, paginasDelEstadoIkigai } from "./ikigaiPaginas";
import { esImagenIkigai } from "./imagenFuenteNativa";

// visorikigai.gettocaboca.com quedó con error 526 (SSL de origen vencido) el 25/11/2026;
// visualikigai.cmpunjabrashancard.pk responde 200 directo y ya está en los puentes nativos instalados.
export const IKIGAI_WEB = "https://visualikigai.cmpunjabrashancard.pk";
const IKIGAI_IMAGENES = "https://img2.1ikvisim.site";
export const IKIGAI_NOMBRE = "Ikigai Mangas";

export function ikigaiDisponible(): boolean {
  return fuenteNativaDisponible();
}

// Su biblioteca filtra por tipo y por género (ids propios de su sitio)
export const IKIGAI_TIPOS = [
  { id: "comic", name: "Cómic" },
  { id: "manga", name: "Manga" },
  { id: "novel", name: "Novela" },
];

export const IKIGAI_GENEROS = [
  { id: "906397904327999491", name: "Acción" },
  { id: "906397904061530115", name: "Aventura" },
  { id: "906409351330037763", name: "Boys Love" },
  { id: "906398112851165187", name: "Comedia" },
  { id: "906397903933407235", name: "Drama" },
  { id: "906397894348570627", name: "Fantasía" },
  { id: "906397894527549443", name: "Romance" },
  { id: "906397894408372227", name: "Shoujo" },
  { id: "906409527934582787", name: "Adulto" },
  { id: "906409351272792067", name: "+18" },
];

const IKIGAI_GENEROS_ADULTOS = new Set([
  "906409527934582787",
  "906409351272792067",
]);

function textoMarcaContenidoAdulto(texto: string): boolean {
  return /(?:^|\s)(?:adulto|adult|\+18)(?:\s|$)/iu.test(texto.replace(/\s+/g, " "));
}

function contenidoNoDisponible(): never {
  throw new Error("Este contenido no está disponible en la edición de Google Play");
}

// Ordenamientos que acepta su biblioteca
export const IKIGAI_ORDENES = [
  { id: "recientes", name: "Recién agregadas" },
  { id: "populares", name: "Populares" },
  { id: "az", name: "A–Z" },
];

export interface FiltrosIkigai {
  q?: string;
  tipo?: string;
  genero?: string;
  orden?: string;
}

export interface SerieIkigai {
  slug: string;
  title: string;
  cover_url: string | null;
  tipo: string | null;
  url_original: string;
}

interface SerieIndiceIkigai {
  id?: string | number;
  name?: string;
  other_names?: string | string[] | null;
  slug?: string;
  cover?: string | null;
  chapter_count?: number;
  type?: string | null;
  format?: string | null;
  is_mature?: boolean;
  view_count?: number;
  status?: string | null;
}

interface RespuestaQwik {
  _entry: string;
  _objs: unknown[];
}

let indiceCompleto: Promise<SerieIndiceIkigai[]> | null = null;

function referenciaQwik(valor: string, total: number): number | null {
  if (!/^[0-9a-z]+$/.test(valor)) return null;
  const indice = Number.parseInt(valor, 36);
  return Number.isInteger(indice) && indice >= 0 && indice < total ? indice : null;
}

/**
 * Qwik guarda cada valor una sola vez y luego usa índices en base 36.
 * Se reconstruye únicamente la respuesta de su propio buscador.
 */
function decodificarQwik(respuesta: RespuestaQwik): unknown {
  const objetos = respuesta._objs;
  const cache = new Map<number, unknown>();

  const resolverIndice = (indice: number): unknown => {
    if (cache.has(indice)) return cache.get(indice);
    const crudo = objetos[indice];

    // Se registra antes de bajar para tolerar referencias compartidas.
    if (Array.isArray(crudo)) {
      const salida: unknown[] = [];
      cache.set(indice, salida);
      for (const valor of crudo) salida.push(resolverValor(valor));
      return salida;
    }
    if (crudo && typeof crudo === "object") {
      const salida: Record<string, unknown> = {};
      cache.set(indice, salida);
      for (const [clave, valor] of Object.entries(crudo)) {
        salida[clave] = resolverValor(valor);
      }
      return salida;
    }

    // Un string almacenado en _objs es un valor real, no otra referencia.
    cache.set(indice, crudo);
    return crudo;
  };

  const resolverValor = (valor: unknown): unknown => {
    if (typeof valor !== "string") return valor;
    const indice = referenciaQwik(valor, objetos.length);
    return indice === null ? valor : resolverIndice(indice);
  };

  return resolverValor(respuesta._entry);
}

function escaparRegex(valor: string): string {
  return valor.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
}

/**
 * El nombre del módulo Qwik cambia en cada despliegue de Ikigai. Se descubre
 * desde el botón Buscar y desde sus imports, en vez de dejar un hash fijo que
 * volvería a romper la lupa al próximo despliegue.
 */
async function descriptorBusquedaIkigai() {
  const doc = await traerDocumento(IKIGAI_WEB + "/series/");
  const evento = doc
    .querySelector('button[aria-label="Buscar"]')
    ?.getAttribute("on:click");
  const moduloBusqueda = evento?.split("#")[0];
  if (!moduloBusqueda || !/^[A-Za-z0-9_-]+\.js$/.test(moduloBusqueda)) {
    throw new Error("Ikigai cambió la entrada de su buscador");
  }

  const codigoBusqueda = await traerTexto(IKIGAI_WEB + "/build/" + moduloBusqueda);
  const fnMatch = codigoBusqueda.match(/await\s+([A-Za-z0-9_$]+)\s*\(\)\.then\(\s*\w+\s*=>\s*\{[^\}]*seriesList/);
  const nombreFn = fnMatch?.[1];

  const importMatch = nombreFn
    ? codigoBusqueda.match(new RegExp(`import\\s*\\{[^}]*\\b([A-Za-z0-9_$]+)\\s+as\\s+${escaparRegex(nombreFn)}\\b[^}]*\\}\\s*from\\s*"\\.\\/([^"]+\\.js)"`))
    : null;
  const nombreExportado = importMatch?.[1] || codigoBusqueda.match(/import\{([A-Za-z0-9_$]+)\s+as\s+[A-Za-z0-9_$]+\}from"\.\/([^"]+\.js)"/)?.[1] || "g";
  const dependencia = importMatch?.[2] || codigoBusqueda.match(/import\{[A-Za-z0-9_$]+\s+as\s+[A-Za-z0-9_$]+\}from"\.\/([^"]+\.js)"/)?.[1];
  if (!dependencia || !/^[A-Za-z0-9_-]+\.js$/.test(dependencia)) {
    throw new Error("Ikigai cambió el módulo de su buscador");
  }

  const codigoDatos = await traerTexto(IKIGAI_WEB + "/build/" + dependencia);
  const exportMatch = codigoDatos.match(new RegExp(`\\b([A-Za-z0-9_$]+)\\s+as\\s+${escaparRegex(nombreExportado)}\\b`));
  const nombreLocal = exportMatch?.[1] || codigoDatos.match(/([A-Za-z_$][\w$]*) as g(?:,|})/)?.[1];
  if (!nombreLocal) throw new Error("Ikigai cambió la exportación de su buscador");

  const simbolo = (codigoDatos.match(
    new RegExp(
      "(?:const\\s+|,|;)\\s*" +
        escaparRegex(nombreLocal) +
        "=\\w+\\(\\w+\\(\"([^\"]+)\"\\)\\)"
    )
  )?.[1] || codigoDatos.match(
    new RegExp(
      "(?:const\\s+|,|;)\\s*" +
        escaparRegex(nombreLocal) +
        "=[^;]*\"(s_[A-Za-z0-9_]+)\""
    )
  )?.[1]);
  if (!simbolo) throw new Error("Ikigai cambió la función de su buscador");

  const qrl = simbolo.split("_").pop();
  if (!qrl || !/^[A-Za-z0-9_-]+$/.test(qrl)) {
    throw new Error("Ikigai devolvió un identificador de búsqueda inválido");
  }
  return { dependencia, simbolo, qrl };
}

async function cargarIndiceCompleto(): Promise<SerieIndiceIkigai[]> {
  const { dependencia, simbolo, qrl } = await descriptorBusquedaIkigai();
  const body = JSON.stringify({
    _entry: "1",
    _objs: ["\u0002" + dependencia + "#" + simbolo, ["0"]],
  });
  const texto = await enviarJsonNativo(
    IKIGAI_WEB + "/series/?qfunc=" + encodeURIComponent(qrl),
    body,
    qrl
  );
  const respuesta = JSON.parse(texto) as RespuestaQwik;
  if (!respuesta || !Array.isArray(respuesta._objs)) {
    throw new Error("Ikigai devolvió una búsqueda inválida");
  }
  const series = decodificarQwik(respuesta);
  if (!Array.isArray(series)) throw new Error("Ikigai cambió el formato de su buscador");
  return series.filter(
    (serie): serie is SerieIndiceIkigai =>
      Boolean(serie && typeof serie === "object" && "slug" in serie && "name" in serie)
  );
}

function indiceIkigai(): Promise<SerieIndiceIkigai[]> {
  if (!indiceCompleto) {
    indiceCompleto = cargarIndiceCompleto().catch((error) => {
      indiceCompleto = null;
      throw error;
    });
  }
  return indiceCompleto;
}

function normalizarBusqueda(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

async function buscarIkigai(
  consulta: string,
  page: number,
  filtros: FiltrosIkigai
) {
  const palabras = normalizarBusqueda(consulta).split(/\s+/).filter(Boolean);
  const todas = await indiceIkigai();
  const resultados = todas
    .filter((serie) => {
      if (isPlayStoreApp() && serie.is_mature === true) return false;
      const nombres = [
        serie.name ?? "",
        ...(Array.isArray(serie.other_names)
          ? serie.other_names
          : serie.other_names
            ? [serie.other_names]
            : []),
      ];
      const texto = normalizarBusqueda(nombres.join(" "));
      const tipo = (serie.format || serie.type || "").toLocaleLowerCase("es");
      return (
        palabras.every((palabra) => texto.includes(palabra)) &&
        (!filtros.tipo || tipo === filtros.tipo.toLocaleLowerCase("es"))
      );
    })
    .sort((a, b) => {
      const aEmpieza = normalizarBusqueda(a.name ?? "").startsWith(palabras[0] ?? "") ? 1 : 0;
      const bEmpieza = normalizarBusqueda(b.name ?? "").startsWith(palabras[0] ?? "") ? 1 : 0;
      return bEmpieza - aEmpieza || (b.view_count ?? 0) - (a.view_count ?? 0);
    });

  const porPagina = 50;
  const inicio = Math.max(0, page - 1) * porPagina;
  const pagina = resultados.slice(inicio, inicio + porPagina);
  const series: SerieIkigai[] = pagina.map((serie) => {
    const slug = String(serie.slug);
    // El índice global entrega rutas del proxy de imágenes, no rutas del
    // catálogo. Resolverlas contra IKIGAI_WEB producía carátulas 404.
    const portada = serie.cover
      ? new URL(serie.cover, IKIGAI_IMAGENES).toString()
      : null;
    return {
      slug,
      title: String(serie.name || "Sin título"),
      cover_url: portada,
      tipo: serie.format || serie.type || null,
      url_original: IKIGAI_WEB + "/series/" + slug + "/",
    };
  });
  return { series, page, hayMas: inicio + porPagina < resultados.length };
}

/** Catálogo paginado (20 obras por página en su biblioteca). */
export async function catalogoIkigai(page: number, filtros: FiltrosIkigai = {}) {
  if (isPlayStoreApp() && filtros.genero && IKIGAI_GENEROS_ADULTOS.has(filtros.genero)) {
    return { series: [] as SerieIkigai[], page, hayMas: false };
  }
  if (filtros.q?.trim()) {
    return buscarIkigai(filtros.q.trim(), page, filtros);
  }

  const qs = new URLSearchParams();
  // su paginador usa "pagina", no "page"
  if (page > 1) qs.set("pagina", String(page));
  // sus filtros llegan como listas: tipos[] y generos[]
  if (filtros.tipo) qs.append("tipos[]", filtros.tipo);
  if (filtros.genero) qs.append("generos[]", filtros.genero);
  // su sitio ordena con "ordenar" + "direccion"
  if (filtros.orden === "populares") {
    qs.set("ordenar", "view_count");
    qs.set("direccion", "desc");
  } else if (filtros.orden === "recientes") {
    qs.set("ordenar", "created_at");
    qs.set("direccion", "desc");
  }

  const doc = await traerDocumento(`${IKIGAI_WEB}/series/${qs.toString() ? `?${qs}` : ""}`);

  // su biblioteca es la grilla más grande de la página
  const grillas = Array.from(doc.querySelectorAll("[class*=grid]")).filter(
    (g) => g.querySelectorAll('a[href^="/series/"]').length >= 10
  );
  const grilla = grillas[grillas.length - 1];

  const series: SerieIkigai[] = [];
  const vistos = new Set<string>();

  for (const a of Array.from(grilla?.querySelectorAll('a[href^="/series/"]') ?? [])) {
    const href = a.getAttribute("href") ?? "";
    const slug = href.split("/series/")[1]?.replace(/\/$/, "");
    if (!slug || vistos.has(slug)) continue;
    const textosTarjeta = [
      a.textContent ?? "",
      ...Array.from(a.querySelectorAll("span, div")).map((el) => el.textContent ?? ""),
    ];
    if (isPlayStoreApp() && textosTarjeta.some(textoMarcaContenidoAdulto)) continue;
    vistos.add(slug);

    // el texto de la tarjeta viene como "TipoTítuloGénero1Género2"
    const img = a.querySelector("img");
    series.push({
      slug,
      title: img?.getAttribute("alt")?.trim() || textoTitulo(a.textContent ?? ""),
      cover_url: img?.getAttribute("src") ?? null,
      tipo: a.querySelector("span,div")?.textContent?.trim() || null,
      url_original: `${IKIGAI_WEB}/series/${slug}/`,
    });
  }

  return { series, page, hayMas: series.length >= 20 };
}

/** Quita el tipo pegado al principio ("CómicTítulo" → "Título"). */
function textoTitulo(texto: string): string {
  const limpio = texto.replace(/\s+/g, " ").trim();
  return limpio.replace(/^(Cómic|Manga|Novela|Manhwa|Manhua)\s*/i, "").slice(0, 90) || "Sin título";
}

export interface CapituloIkigai {
  id: string;
  numero: string | null;
  fecha: string | null;
}

export interface FichaIkigai {
  slug: string; title: string; cover_url: string | null; description: string | null;
  generos: string[]; capitulos: CapituloIkigai[]; url_original: string; completa: boolean;
}

async function documentoIkigai(url: string, signal?: AbortSignal): Promise<Document> {
  signal?.throwIfAborted();
  if (!signal) return traerDocumento(url);
  // El puente nativo termina su petición en curso, pero una cancelación ya no
  // inicia las siguientes páginas ni deja la cola esperando al puente.
  return new Promise((resolve, reject) => {
    const cancelar = () => reject(new DOMException("Consulta cancelada", "AbortError"));
    signal.addEventListener("abort", cancelar, { once: true });
    traerDocumento(url).then(resolve, reject).finally(() => signal.removeEventListener("abort", cancelar));
  });
}

async function primeraFichaIkigai(slug: string, signal?: AbortSignal) {
  if (!/^[\w-]{1,500}$/.test(slug)) throw new Error("Referencia de Ikigai inválida");
  const url = `${IKIGAI_WEB}/series/${slug}/`;
  const primera = await documentoIkigai(url, signal);
  // El menú general también contiene enlaces a géneros. Solo el article de
  // la ficha clasifica esta obra; no usar todo el documento como alternativa.
  const ficha = primera.querySelector("h1")?.closest("article");
  if (!ficha) throw new Error("Ikigai cambió el formato de la ficha");
  const titulo = ficha.querySelector("h1")?.textContent?.trim() || "Sin título";
  const enlacesGeneros = Array.from(ficha.querySelectorAll('a[href*="generos"]'));
  const generos = [...new Set(enlacesGeneros.map(g => g.textContent?.trim() ?? "").filter(Boolean))];
  if (isPlayStoreApp() && (generos.some(textoMarcaContenidoAdulto) || enlacesGeneros.some(g => {
    const href = new URL(g.getAttribute("href") || "", IKIGAI_WEB);
    return href.searchParams.getAll("generos[]").some(id => IKIGAI_GENEROS_ADULTOS.has(id));
  }))) contenidoNoDisponible();
  const portada = Array.from(ficha.querySelectorAll("img")).find(i => i.getAttribute("alt")?.trim() === titulo)?.getAttribute("src") ?? null;
  const parrafos = Array.from(ficha.querySelectorAll("p")).map(p => p.textContent?.trim() ?? "").sort((a, b) => b.length - a.length);
  const datos = { slug, title: titulo, cover_url: portada, description: parrafos[0] || null, generos, url_original: url };
  return { primera, datos };
}

/** Una tarjeta necesita la carátula de la ficha, incluso si la obra tiene cientos de capítulos. */
export async function portadaIkigai(slug: string) {
  const { datos } = await primeraFichaIkigai(slug);
  return datos.cover_url;
}

/**
 * Ficha de una serie con TODOS sus capítulos.
 *
 * Su ficha muestra 24 capítulos por página (con el parámetro "pagina"), así
 * que se recorren todas hasta que dejan de aparecer capítulos nuevos.
 */
async function serieIkigaiDeLaFuente(slug: string, onPartial?: (ficha: FichaIkigai) => void, signal?: AbortSignal): Promise<FichaIkigai> {
  const { primera, datos } = await primeraFichaIkigai(slug, signal);
  const url = datos.url_original;
  const capitulos: CapituloIkigai[] = [];
  const vistos = new Set<string>();
  const agregar = (doc: Document) => {
    const antes = capitulos.length;
    for (const a of Array.from(doc.querySelectorAll('a[href^="/capitulo/"]'))) {
      const id = (a.getAttribute("href") ?? "").split("/capitulo/")[1]?.replace(/\/$/, "");
      if (!id || !/^\d{1,20}$/.test(id) || vistos.has(id)) continue;

      // el número vive en el título de la tarjeta; el texto del enlace
      // completo mezcla los "me gusta", las visitas y la fecha
      const titulo = a.querySelector("h3")?.textContent?.trim() ?? "";
      if (!titulo) continue; // "Primer Capítulo" y "Último Capítulo" no tienen tarjeta

      vistos.add(id);
      capitulos.push({
        id,
        numero: titulo.replace(/^Cap[íi]tulo\s*/i, "").trim() || null,
        fecha:
          (typeof a.querySelector("time")?.getAttribute === "function"
            ? a.querySelector("time")?.getAttribute("datetime")?.trim()
            : null) ||
          a.querySelector("time")?.textContent?.trim() ||
          fechaDelTexto(a.textContent ?? ""),
      });
    }

    return capitulos.length - antes;
  };
  const paginacion = (doc: Document) => Array.from(doc.querySelectorAll('a[href*="pagina="]')).flatMap(a => {
    try {
      const u = new URL(a.getAttribute("href") || "", url);
      const n = Number(u.searchParams.get("pagina"));
      return u.origin === IKIGAI_WEB && u.pathname === new URL(url).pathname && Number.isInteger(n) && n >= 1 && n <= 300 ? [n] : [];
    } catch { return []; }
  });
  agregar(primera);
  onPartial?.({ ...datos, capitulos: [...capitulos].reverse(), completa: false });
  let ultima = Math.max(1, ...paginacion(primera));
  if (ultima > 1) {
    // Dos páginas como máximo en paralelo. Se agregan en orden, no según cuál
    // llegue primero. También seguimos un paginador que solo muestre «siguiente».
    for (let pagina = 2; pagina <= ultima;) {
      const numeros = [pagina, pagina + 1].filter(n => n <= ultima);
      const documentos = await Promise.all(numeros.map(n => documentoIkigai(`${url}?pagina=${n}`, signal)));
      for (const doc of documentos) {
        if (!agregar(doc)) throw new Error("Ikigai no entregó todos los capítulos. Reintentá la ficha.");
        ultima = Math.max(ultima, ...paginacion(doc));
      }
      pagina += numeros.length;
    }
  } else if (capitulos.length >= 24) {
    // Si cambian el paginador, conservamos el recorrido anterior: nunca dar
    // por completa una obra larga usando solo sus primeros 24 capítulos.
    for (let pagina = 2; pagina <= 300; pagina++) {
      if (!agregar(await documentoIkigai(`${url}?pagina=${pagina}`, signal))) break;
      if (pagina === 300) throw new Error("Ikigai no pudo completar la lista de capítulos");
    }
  }
  return { ...datos, capitulos: capitulos.reverse(), completa: true };
}

/** La ficha puede recorrer decenas de páginas; se reutiliza al abrir el lector. */
export async function serieIkigai(
  slug: string,
  fresco = false,
  onCached?: (ficha: FichaIkigai) => void,
  signal?: AbortSignal,
) {
  if (typeof window === "undefined") return serieIkigaiDeLaFuente(slug, onCached, signal);
  // v3 descarta metadatos públicos con géneros del menú, no la biblioteca.
  const clave = `ikigai:ficha:v3:${isPlayStoreApp() ? "play" : "normal"}:${slug}`;
  if (fresco) {
    const ficha = await serieIkigaiDeLaFuente(slug, onCached, signal);
    await guardarCacheAndroid(clave, ficha, { publicCache: true });
    return ficha;
  }
  return cargarConCacheAndroid(clave, limite => serieIkigaiDeLaFuente(slug, onCached, signal ?? limite), {
    publicCache: true,
    freshForMs: 5 * 60_000,
    maxAgeMs: 24 * 60 * 60_000,
    timeoutMs: 120_000,
    onCached,
  });
}

/** Rescata "hace 7 h" o "12/03/2026" del texto de la tarjeta. */
function fechaDelTexto(texto: string): string | null {
  const limpio = texto.replace(/\s+/g, " ");
  return (
    limpio.match(/hace\s+[^,]{2,18}/i)?.[0]?.trim() ??
    limpio.match(/\d{1,2}\/\d{1,2}\/\d{2,4}/)?.[0] ??
    null
  );
}

/** Recupera también el progreso redondeado por versiones anteriores. */
export async function lecturaIkigai(chapterId: string, slug: string) {
  const desdePlay = isPlayStoreApp();
  if (desdePlay && !slug) throw new Error("Abrí este capítulo desde la ficha de la serie");

  // En Play siempre se valida la clasificación ANTES de pedir imágenes.
  // En las demás variantes una ficha caída no impide abrir un id exacto.
  const ficha = slug ? await serieIkigai(slug).catch((err) => {
    if (desdePlay) throw err;
    return null;
  }) : null;
  const id = recuperarIdIkigai(chapterId, ficha?.capitulos ?? []);
  const cap = await capituloIkigai(id);
  if (cap.paginas.length === 0) throw new Error("Este capítulo no tiene páginas");
  return { cap, ficha };
}

/** Páginas de un capítulo (su visor las marca con el atributo q:key). */
export async function capituloIkigai(chapterId: string) {
  // /capitulo/<id> redirige al visor, en otro dominio
  const doc = await traerDocumento(`${IKIGAI_WEB}/capitulo/${chapterId}/`);

  // Es una segunda barrera para enlaces profundos. La ficha sigue siendo la
  // fuente principal de la clasificación, pero Qwik suele serializarla también
  // dentro del documento del visor.
  if (isPlayStoreApp()) {
    const html = doc.documentElement?.innerHTML ?? "";
    const clasificaciones = Array.from(doc.querySelectorAll('script[type="qwik/json"]'))
      .map(s => adultoDelEstadoIkigai(s.textContent ?? "", chapterId));
    const adulto = clasificaciones.includes(true);
    const clasificado = clasificaciones.some(v => typeof v === "boolean");
    if (adulto || (!clasificado && /["']is_mature["']\s*:\s*true/i.test(html))) {
      contenidoNoDisponible();
    }
  }

  const paginas: string[] = [];
  for (const el of Array.from(doc.querySelectorAll("*"))) {
    const clave = el.getAttribute("q:key");
    if (!clave || paginas.includes(clave)) continue;
    if (/^https?:\/\/.+\.(webp|jpg|jpeg|png)$/i.test(clave)) paginas.push(clave);
  }

  // El SSR puede pintar solo los primeros bloques. Usar la lista completa
  // del mismo ID cuando esté disponible, sin concatenar respuestas ni portadas.
  for (const estado of Array.from(doc.querySelectorAll('script[type="qwik/json"]'))) {
    const lista = paginasDelEstadoIkigai(estado.textContent ?? "", chapterId);
    if (!lista.length) continue;
    const propias = paginas.filter(url => esImagenIkigai(url) && new URL(url).pathname.includes("/" + chapterId + "/"));
    paginas.splice(0, paginas.length, ...(propias.length > lista.length ? propias : lista));
    break;
  }

  return {
    id: chapterId,
    titulo: doc.querySelector("title")?.textContent?.split("-")[0]?.trim() ?? null,
    paginas,
    url_original: `${IKIGAI_WEB}/capitulo/${chapterId}/`,
  };
}
