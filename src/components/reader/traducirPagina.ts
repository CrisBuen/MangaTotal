import { cargarImagenNativa, esImagenNativaSoportada } from "@/lib/imagenFuenteNativa";
import { installedVersionCode } from "@/lib/appVersion";
import { traducirDialogos } from "./glosarioManga";

export type Bloque = { x: number; y: number; w: number; h: number; texto: string;
  lineas?: [number, number, number, number, string][] };
type Motor = {
  procesar(p: { idioma: string; imagen: string; intermedio?: boolean }): Promise<{ bloques: Bloque[]; parcial?: boolean }>;
  modelo?(): Promise<{ directorio: string }>;
  liberar(): Promise<void>;
};

export function motor() {
  return (window as Window & { Capacitor?: { Plugins?: { Traduccion?: Motor } } }).Capacitor?.Plugins?.Traduccion;
}

export const nombreCache = (id: number) => "mt-ocr-v1-" + id;

export type Franja = {
  img: HTMLImageElement; src: string; y: number; alto: number; ancho: number; total: number;
};

const medidas = new WeakMap<HTMLImageElement, Franja[]>();
const hashes = new WeakMap<Franja, string>();
const escrituras = new Map<number, number>();

// En tiras largas, buscar una separación de viñetas cerca del corte. Se
// muestrea una miniatura una sola vez, sin guardar la imagen del capítulo.
function cortes(img: HTMLImageElement, total: number) {
  const paso = Math.ceil(total / Math.ceil(total / 1800));
  const limites = [0];
  for (let y = paso; y < total; y += paso) limites.push(y);
  limites.push(total);
  if (limites.length < 3) return limites;
  const muestra = document.createElement("canvas");
  muestra.width = 160;
  muestra.height = Math.min(8192, Math.ceil(total / 3));
  const ctx = muestra.getContext("2d");
  if (!ctx) return limites;
  try {
    ctx.drawImage(img, 0, 0, muestra.width, muestra.height);
    const datos = ctx.getImageData(0, 0, muestra.width, muestra.height).data;
    const escala = muestra.height / total;
    for (let i = 1; i < limites.length - 1; i++) {
      const centro = limites[i];
      let mejor = Infinity;
      for (let y = centro - 112; y <= centro + 112; y += 3) {
        let coste = Math.abs(centro - y) * 0.4;
        for (let fila = -3; fila <= 3; fila++) {
          const inicio = (Math.round(y * escala) + fila) * muestra.width * 4;
          for (let x = inicio + 4; x < inicio + muestra.width * 4; x += 4) {
            coste += Math.abs(datos[x + 1] - datos[x - 3]);
          }
        }
        if (coste < mejor) { mejor = coste; limites[i] = y; }
      }
    }
  } catch { /* El CDN puede impedir inspeccionar píxeles antes del puente nativo. */ }
  return limites;
}

export function franjas(img: HTMLImageElement) {
  const previa = medidas.get(img);
  if (previa?.[0]?.src === img.currentSrc) return previa;
  const ancho = Math.min(1200, img.naturalWidth);
  const total = Math.round(img.naturalHeight * ancho / img.naturalWidth);
  const limites = cortes(img, total);
  const lista: Franja[] = [];
  for (let i = 1; i < limites.length; i++) {
    const y = limites[i - 1];
    lista.push({ img, src: img.currentSrc, y, alto: limites[i] - y, ancho, total });
  }
  medidas.set(img, lista);
  return lista;
}

// El hash de píxeles evita mezclar páginas aunque cambien la URL firmada,
// el blob temporal o la numeración. Nunca guardar la imagen ni el original.
async function hashRecorte(blob: Blob) {
  const bytes = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

export async function traducir(f: Franja, idioma: string, cuenta: number, signal: AbortSignal,
  alternativo?: (frases: string[]) => Promise<string[]>) {
  const codigo = installedVersionCode();
  const version = codigo >= 43 ? "dialogos-v5/" : codigo >= 42 ? "dialogos-v4/" : codigo >= 39 ? "dialogos-v3/" : codigo >= 38 ? "dialogos-v2/" : "";
  const prefijo = location.origin + "/__ocr__/" + version + (alternativo ? "bergamot-" : "") + idioma + "/";
  const cache = await window.caches?.open(nombreCache(cuenta)).catch(() => undefined);
  const anterior = hashes.get(f);
  if (anterior) {
    const hit = await cache?.match(prefijo + anterior).catch(() => undefined);
    if (hit) return await hit.json() as Bloque[];
  }
  signal.throwIfAborted();
  const lienzo = document.createElement("canvas");
  lienzo.width = f.ancho;
  lienzo.height = f.alto;
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("Sin memoria para procesar la imagen.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, f.ancho, f.alto);
  // Solo para CDN directos sin CORS. El puente reutiliza su caché en memoria
  // y, si falta la imagen, consulta al CDN permitido sin recurrir al proxy.
  if (/^https?:/.test(f.src) && new URL(f.src).origin !== location.origin) {
    if (!esImagenNativaSoportada(f.src)) throw new Error("Esta imagen externa no admite traducción local.");
    const archivo = await cargarImagenNativa(f.src, { signal, prioridad: 0 });
    const mapa = await createImageBitmap(archivo);
    try { ctx.drawImage(mapa, 0, -f.y, f.ancho, f.total); } finally { mapa.close(); }
  } else ctx.drawImage(f.img, 0, -f.y, f.ancho, f.total);
  const blob = await new Promise<Blob>((ok, fallo) =>
    lienzo.toBlob(b => b ? ok(b) : fallo(new Error("No se pudo leer la página.")), "image/jpeg", 0.9)
  );
  lienzo.width = 0;
  const hash = await hashRecorte(blob);
  hashes.set(f, hash);
  const url = prefijo + hash;
  const previa = anterior === hash ? undefined : await cache?.match(url).catch(() => undefined);
  if (previa) return await previa.json() as Bloque[];
  const imagen = await new Promise<string>((ok, fallo) => {
    const lector = new FileReader();
    lector.onload = () => ok(String(lector.result).split(",")[1]);
    lector.onerror = () => fallo(new Error("No se pudo procesar la imagen."));
    lector.readAsDataURL(blob);
  });
  signal.throwIfAborted();
  const { bloques, parcial } = await motor()!.procesar({ idioma, imagen, intermedio: !!alternativo });
  signal.throwIfAborted();
  if (alternativo && bloques.length) {
    const frases = await traducirDialogos(bloques.map(b => b.texto), alternativo);
    signal.throwIfAborted();
    bloques.forEach((b, i) => {
      b.texto = frases[i];
    });
  }
  if (cache && bloques.length && !parcial) {
    try {
      const json = JSON.stringify(bloques);
      if (json.length <= 32000) {
        await cache.put(url, new Response(json));
        // Recortar por lotes para limitar espacio y operaciones de disco.
        const n = escrituras.get(cuenta) ?? 0;
        escrituras.set(cuenta, (n + 1) % 32);
        if (n === 0) {
          const entradas = await cache.keys();
          if (entradas.length > 768) await Promise.all(entradas.slice(0, 80).map(k => cache.delete(k)));
        }
      }
    } catch { /* Sin espacio sigue funcionando para la página en pantalla. */ }
  }
  return bloques;
}
