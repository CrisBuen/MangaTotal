import { ajustesMovil } from "./rendimientoAndroid";
import { esConexionLenta } from "./androidCache";
import { cargarImagenNativa, esImagenNativaSoportada, extraerUrlSubyacente } from "./imagenFuenteNativa";

const MB = 1024 * 1024;
const DIA = 86400000;
type Entrada = { url: string; blob: Blob; usada: number; guardada: number };
let apertura: Promise<IDBDatabase> | undefined;

function abrir() {
  apertura ??= new Promise<IDBDatabase>((resolve, reject) => {
    const pedido = indexedDB.open("mangatotal-portadas", 1);
    pedido.onupgradeneeded = () => {
      const imagenes = pedido.result.createObjectStore("imagenes", { keyPath: "url" });
      imagenes.createIndex("uso", "usada");
      pedido.result.createObjectStore("control");
    };
    pedido.onsuccess = () => {
      const db = pedido.result;
      db.onversionchange = () => { db.close(); apertura = undefined; };
      resolve(db);
    };
    pedido.onerror = () => { apertura = undefined; reject(pedido.error); };
  });
  return apertura;
}

function resultado<T>(peticion: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    peticion.onsuccess = () => resolve(peticion.result);
    peticion.onerror = () => reject(peticion.error);
  });
}

export async function bytesPortadas() {
  const db = await abrir();
  return Number(await resultado(db.transaction("control").objectStore("control").get("bytes")) ?? 0);
}

async function leer(url: string): Promise<Entrada | undefined> {
  const db = await abrir();
  const tabla = db.transaction("imagenes", "readwrite").objectStore("imagenes");
  const entrada: Entrada | undefined = await resultado(tabla.get(url));
  if (entrada && Date.now() - entrada.usada > 60_000) tabla.put({ ...entrada, usada: Date.now() });
  return entrada;
}

// El contador y los archivos se actualizan juntos, incluso cuando llegan varias portadas a la vez.
export async function ajustarPortadas(nueva?: Entrada, vaciar = false) {
  const db = await abrir();
  const limite = ajustesMovil().limite * MB;
  const tx = db.transaction(["imagenes", "control"], "readwrite");
  const tabla = tx.objectStore("imagenes");
  const control = tx.objectStore("control");
  const fin = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  if (!limite || vaciar) {
    tabla.clear();
    control.put(0, "bytes");
  } else {
    const contador = control.get("bytes");
    const anterior = nueva ? tabla.get(nueva.url) : null;
    const ultima = anterior ?? contador;
    ultima.onsuccess = () => {
      let bytes = Number(contador.result ?? 0);
      if (nueva) {
        bytes += nueva.blob.size - (anterior?.result?.blob.size ?? 0);
        tabla.put(nueva);
      }
      if (bytes <= limite) {
        control.put(bytes, "bytes");
        return;
      }
      const cursor = tabla.index("uso").openCursor();
      cursor.onsuccess = () => {
        const fila = cursor.result;
        if (fila && bytes > limite) {
          bytes -= fila.value.blob.size;
          fila.delete();
          fila.continue();
        } else control.put(bytes, "bytes");
      };
    };
  }
  return fin;
}

// Solo imágenes de las fuentes integradas. El puente no sigue redirecciones de estos hosts.
const hostsDirectos = new Set([
  "img.imolbl1.site", "img2.1ikvisim.site", "cdn.jkdesa.com", "jkanime.net",
  "tioanime.com", "mundodonghua.com", "www.mundodonghua.com", "img.hentaihaven.xxx",
  "s4.anilist.co", "s3.anilist.co", "cdn.zonatmo.to",
]);

export function clavePortada(src: string) {
  try {
    const url = new URL(extraerUrlSubyacente(src));
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.href.length > 4096) return null;
    if (esImagenNativaSoportada(url.href) && !/^\d+\./.test(url.hostname)) return url.href;
    if (hostsDirectos.has(url.hostname) && /\.(?:jpe?g|webp|png|gif|avif)$/i.test(url.pathname)) return url.href;
  } catch { /* Las imágenes locales siguen su recorrido normal. */ }
  return null;
}

type HttpAndroid = { get: (opciones: object) => Promise<{ status: number; data: string; headers: Record<string, string> }> };

async function descargar(url: string, signal: AbortSignal) {
  if (esImagenNativaSoportada(url)) return cargarImagenNativa(url, { signal, prioridad: -1 });
  const http = (window as Window & { Capacitor?: { Plugins?: { CapacitorHttp?: HttpAndroid } } }).Capacitor?.Plugins?.CapacitorHttp;
  if (!http) return null;
  const res = await http.get({ url, responseType: "arraybuffer", disableRedirects: true, connectTimeout: 5000, readTimeout: 8000 });
  if (res.status !== 200 || typeof res.data !== "string" || res.data.length > 4 * MB) return null;
  const mime = new Headers(res.headers).get("content-type")?.split(";")[0];
  if (!mime || !/^image\/(jpeg|webp|png|gif|avif)$/i.test(mime)) return null;
  const binario = atob(res.data);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

type Trabajo = {
  consumidores: number;
  control: AbortController;
  iniciar: () => void;
  promesa: Promise<Blob | null>;
};
const pendientes = new Map<string, Trabajo>();
const cola: Trabajo[] = [];
let activas = 0;
let generacion = 0;

function avanzar() {
  while (cola.length && activas < (esConexionLenta() ? 1 : 3)) {
    activas++;
    cola.shift()!.iniciar();
  }
}

export function cancelarPortadas() {
  generacion++;
  for (const tarea of pendientes.values()) tarea.control.abort();
  pendientes.clear();
}

function pedir(url: string, signal: AbortSignal) {
  let tarea = pendientes.get(url);
  if (!tarea || tarea.control.signal.aborted) {
    const control = new AbortController();
    const inicio = generacion;
    let iniciar!: () => void;
    const turno = new Promise<void>(resolve => { iniciar = resolve; });
    const promesa = turno.then(async () => {
      if (control.signal.aborted) return null;
      const blob = await descargar(url, control.signal);
      if (!blob?.size || control.signal.aborted || inicio !== generacion) return null;
      if (blob.size <= 3 * MB) {
        const ahora = Date.now();
        void ajustarPortadas({ url, blob, usada: ahora, guardada: ahora }).catch(() => {});
      }
      return blob;
    }).catch(() => null).finally(() => {
      if (pendientes.get(url)?.control === control) pendientes.delete(url);
      activas--;
      avanzar();
    });
    tarea = { control, iniciar, promesa, consumidores: 0 };
    pendientes.set(url, tarea);
    cola.push(tarea);
  }
  const compartida = tarea;
  compartida.consumidores++;
  const salir = () => {
    if (--compartida.consumidores === 0) compartida.control.abort();
  };
  signal.addEventListener("abort", salir, { once: true });
  avanzar();
  return compartida.promesa.finally(() => signal.removeEventListener("abort", salir));
}

export async function portadaLocal(url: string, signal: AbortSignal) {
  if (!ajustesMovil().limite) return null;
  const entrada = await leer(url).catch(() => undefined);
  if (signal.aborted) return null;
  if (entrada) {
    if (Date.now() - entrada.guardada > 7 * DIA && !document.hidden && navigator.onLine && !esConexionLenta()) {
      void pedir(url, signal);
    }
    return entrada.blob;
  }
  return pedir(url, signal);
}
