import type { ReaderPage } from "@/components/reader/types";

type Pagina = { ancho: number; alto: number; total: number; datos?: string; url?: string };
type Puente = {
  abrir(params: { cuenta: number; obra: string; capitulo: string; confirmar: boolean }): Promise<Pagina>;
  siguiente(): Promise<Pagina>;
  finalizar?(params: { completo: boolean }): Promise<void>;
  cerrar(): Promise<void>;
};

export function lectorAndroid() {
  return (window as Window & { Capacitor?: { Plugins?: { LecturaPrivada?: Puente } } })
    .Capacitor?.Plugins?.LecturaPrivada;
}

export function liberar(paginas: ReaderPage[]) {
  for (const p of paginas) if (p.url.startsWith("blob:")) URL.revokeObjectURL(p.url);
}

export async function abrirCapitulo(puente: Puente, cuenta: number, obra: string, capitulo: string, signal: AbortSignal) {
  const paginas: ReaderPage[] = [];
  const cancelar = () => { void puente.cerrar().catch(() => {}); };
  signal.addEventListener("abort", cancelar, { once: true });
  let bytes = 0;
  let recibido = false;
  try {
    let p = await puente.abrir({ cuenta, obra, capitulo, confirmar: !!puente.finalizar });
    recibido = true;
    const total = p.total;
    if (!Number.isInteger(total) || total < 1 || total > 400) throw Error("Cantidad de páginas inválida.");
    for (let i = 0; i < total; i++) {
      if (i) p = await puente.siguiente();
      signal.throwIfAborted();
      if (p.total !== total || !(p.ancho > 0 && p.alto > 0)) throw Error("Capítulo incompleto.");
      let url: string;
      if (p.datos && /^data:image\/(webp|png|jpeg);base64,/.test(p.datos)) {
        const binario = atob(p.datos.slice(p.datos.indexOf(",") + 1));
        const contenido = new Uint8Array(binario.length);
        for (let j = 0; j < binario.length; j++) contenido[j] = binario.charCodeAt(j);
        const blob = new Blob([contenido], { type: p.datos.slice(5, p.datos.indexOf(";")) });
        bytes += blob.size;
        if (!blob.size || bytes > 128 * 1024 * 1024) throw Error("El capítulo supera el límite de memoria.");
        url = URL.createObjectURL(blob);
      } else if (p.url && /^https:\/\/(cdn|data)\.codearctraducciones\.com\/manga\//.test(p.url)) {
        url = p.url;
      } else throw Error("Página no disponible.");
      paginas.push({ url, width: p.ancho, height: p.alto, pageNumber: i + 1 });
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      img.src = url;
      await img.decode();
      signal.throwIfAborted();
    }
    await puente.finalizar?.({ completo: true });
    signal.throwIfAborted();
    return paginas;
  } catch (e) {
    liberar(paginas);
    if (recibido && !signal.aborted && puente.finalizar && !(e instanceof Error && e.message === "Cancelado")) {
      // El APK conserva la sesión oficial hasta que el usuario decida salir.
      await puente.finalizar({ completo: false }).catch(() => {});
    }
    cancelar();
    throw e;
  } finally {
    signal.removeEventListener("abort", cancelar);
  }
}
