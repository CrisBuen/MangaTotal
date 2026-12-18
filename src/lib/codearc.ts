// Solo metadatos públicos. No ejecutar scripts ni solicitar el acceso al lector.
async function html(url: URL) {
  const r = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("Code Arc no disponible");
  return r.text();
}

function texto(s: string) {
  return s.replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
}

function portada(url: string | undefined, id: string) {
  if (!url || !/^https:\/\/(cdn|data)\.codearctraducciones\.com\/manga\//.test(url)) return null;
  return new URL(url).pathname.startsWith("/manga/" + id + "/portada/") ? url : null;
}

export async function catalogo(base: string, q: string, p: number) {
  const url = new URL("list", base);
  url.searchParams.set("page", String(p));
  if (q) url.searchParams.set("search", q);
  const h = await html(url);
  const obras = [];
  for (const a of h.matchAll(/<a\b([^>]*\baria-label="([^"]+)"[^>]*)>([\s\S]*?)<\/a>/g)) {
    const href = a[1].match(/\bhref="([^"]+)"/)?.[1];
    const id = href?.slice(base.length);
    if (!href?.startsWith(base) || !id || !/^\d{6,9}$/.test(id)) continue;
    obras.push({ id, titulo: texto(a[2]), imagen: portada(a[3].match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1], id) });
  }
  const total = h.replaceAll('\\"', '"').match(/"totalPages":(\d+),"currentPage":\d+/);
  if (!obras.length && !total && !/Lista de mangas/i.test(h)) throw new Error("Formato desconocido");
  return { obras, paginas: Number(total?.[1] ?? 1) };
}

export async function ficha(base: string, id: string) {
  if (!/^\d{6,9}$/.test(id)) throw new Error("Identificador incorrecto");
  const h = await html(new URL(id, base));
  const titulo = texto(h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "");
  const imagen = portada(h.match(/<meta property="og:image" content="([^"]+)"/)?.[1], id);
  let datos = "";
  for (const m of h.matchAll(/<script[^>]*>self\.__next_f\.push\((.*?)\)<\/script>/gs)) {
    const [tipo, s] = JSON.parse(m[1]);
    if (tipo === 1 && typeof s === "string") datos += s;
  }
  const inicio = datos.indexOf('"mangaSlugValue":"' + id + '"');
  const lista = datos.slice(inicio).match(/"chapters":(\[.*?\]),"mainGrupo"/s);
  if (!titulo || inicio < 0 || !lista) throw new Error("Ficha incompleta");
  const capitulos = JSON.parse(lista[1]).map((c: { numero: string; is_exclusive: boolean }) => ({
    numero: String(c.numero), exclusivo: c.is_exclusive !== false,
  })) as { numero: string; exclusivo: boolean }[];
  return { id, titulo, imagen, capitulos: capitulos.filter(c => /^\d{1,6}(\.\d{1,4})?$/.test(c.numero)) };
}
