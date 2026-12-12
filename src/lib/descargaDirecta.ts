import { fuenteNativaDisponible, traerJson } from "./fuenteNativa";

// Solo para URLs construidas por los adaptadores. Si la fuente bloquea CORS,
// una descarga no debe convertirse en decenas de invocaciones al servidor.
export async function respuestaDirecta(url: string): Promise<Response> {
  const respuesta = await fetch(url, {
    credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(25000),
  });
  if (!respuesta.ok) throw new Error("La fuente no permitió descargar este capítulo.");
  return respuesta;
}

export async function jsonDirecto<T>(url: string): Promise<T> {
  if (fuenteNativaDisponible()) return traerJson<T>(url);
  return (await respuestaDirecta(url)).json();
}

// El botón solo se ofrece en la ficha autorizada. No seguir las versiones
// alojadas fuera de MangaDex ni usar la variante comprimida dataSaver.
export async function descargarPaginasMd(id: string, externa: string | null) {
  if (externa || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Abrí el capítulo en el sitio del grupo.");
  }
  const url = "https://api.mangadex.org/at-home/server/" + id;
  type Nodo = { baseUrl: string; chapter: { hash: string; data: string[] } };
  // Las versiones anteriores del puente aún no admiten api.mangadex.org.
  const { baseUrl, chapter } = await jsonDirecto<Nodo>(url).catch(async error => {
    if (!fuenteNativaDisponible()) throw error;
    return (await respuestaDirecta(url)).json() as Promise<Nodo>;
  });
  const base = new URL(baseUrl);
  if (base.protocol !== "https:" || !/(^|\.)mangadex\.(org|network)$/.test(base.hostname) ||
      !/^[a-f0-9]+$/i.test(chapter.hash) || !Array.isArray(chapter.data)) {
    throw new Error("MangaDex no entregó un nodo de imágenes válido.");
  }
  return chapter.data.map(file => base.origin + "/data/" + chapter.hash + "/" + encodeURIComponent(file));
}
