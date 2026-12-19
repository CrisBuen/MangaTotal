"use client";

import { useEffect, useRef, useState } from "react";
import { CascadeReader } from "@/components/reader/CascadeReader";
import { RtlReader } from "@/components/reader/RtlReader";
import { AjustesLectura, BotonAjustes } from "@/components/reader/AjustesLectura";
import type { ReaderPage, ReadingMode } from "@/components/reader/types";
import { liberar } from "./lectorAndroid";

const imagen = /\.(?:webp|png|jpe?g|avif)$/i;
const ordenar = new Intl.Collator("es", { numeric: true });
const limite = 128 * 1024 * 1024;

export async function abrirArchivos(archivos: File[]) {
  if (archivos.reduce((sum, a) => sum + a.size, 0) > limite) throw new Error("Máximo 128 MB.");
  let blobs: Blob[] = [];
  if (archivos.length === 1 && /\.(?:cbz|zip)$/i.test(archivos[0].name)) {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(archivos[0]);
    const entradas = zip.file(imagen).filter(e => !e.name.startsWith("__MACOSX/"));
    if (entradas.length > 400) throw new Error("Máximo 400 páginas.");
    let bytes = 0;
    for (const e of entradas.sort((a, b) => ordenar.compare(a.name, b.name))) {
      // Cortar durante la descompresión antes de agotar la memoria del teléfono.
      const pagina = await new Promise<Blob>((resolve, reject) => {
        const partes: BlobPart[] = [];
        const archivo = e as typeof e & {
          internalStream(tipo: "uint8array"): import("jszip").JSZipStreamHelper<Uint8Array>;
        };
        const flujo = archivo.internalStream("uint8array");
        flujo.on("data", chunk => {
          bytes += chunk.byteLength;
          if (bytes > limite) {
            flujo.pause();
            reject(new Error("El capítulo descomprimido supera 128 MB."));
          } else partes.push(chunk.slice().buffer);
        }).on("error", reject).on("end", () => resolve(new Blob(partes))).resume();
      });
      blobs.push(pagina);
    }
  } else {
    blobs = archivos.filter(a => imagen.test(a.name)).sort((a, b) => ordenar.compare(a.name, b.name));
  }
  if (!blobs.length || blobs.length > 400) throw new Error("Seleccioná entre 1 y 400 imágenes.");
  return blobs.map((b, i) => ({ pageNumber: i + 1, url: URL.createObjectURL(b), width: 0, height: 0 }));
}

export default function CapituloLocal({ paginas, inicio, numero, clave, guardar, cerrar }: {
  paginas: ReaderPage[]; inicio: number; numero: string; clave: string;
  guardar: (pagina: number) => Promise<void>; cerrar: (pagina: number) => void;
}) {
  const [pagina, mover] = useState(Math.min(inicio, paginas.length));
  const [modo, cambiar] = useState<ReadingMode>("cascade");
  const [ajustes, abrir] = useState(false);
  const [fallo, error] = useState(false);
  const persistir = useRef(guardar);
  persistir.current = guardar;
  const ultima = useRef(0);
  function enviar(n: number) {
    if (ultima.current === n) return;
    ultima.current = n;
    void persistir.current(n).then(() => error(false)).catch(() => {
      if (ultima.current === n) ultima.current = 0;
      error(true);
    });
  }
  useEffect(() => {
    const temporizador = setTimeout(() => enviar(pagina), 2500);
    const ocultar = () => { if (document.hidden) enviar(pagina); };
    document.addEventListener("visibilitychange", ocultar);
    return () => {
      clearTimeout(temporizador);
      document.removeEventListener("visibilitychange", ocultar);
    };
  }, [pagina]);
  function salir() {
    enviar(pagina);
    cerrar(pagina);
  }
  const salida = useRef(salir);
  salida.current = salir;
  useEffect(() => {
    window.scrollTo(0, 0);
    window.history.pushState(null, "", "#local");
    const atras = () => { if (!location.hash) salida.current(); };
    window.addEventListener("popstate", atras);
    return () => {
      window.removeEventListener("popstate", atras);
      liberar(paginas);
    };
  }, [paginas]);
  return <div className="bg-canvas">
    <div className="sticky top-0 z-40 flex h-14 items-center justify-between bg-canvas px-4 text-sm">
      <button className="min-h-11 text-accent-ink" onClick={() => history.back()}>← Ficha</button>
      <span>Cap. {numero} · {pagina} / {paginas.length}</span>
      {fallo && <button onClick={() => enviar(pagina)}>Reintentar guardado</button>}
    </div>
    {modo === "cascade" ?
      <CascadeReader pages={paginas} initialPage={pagina} onPageVisible={mover} progressKey={clave} /> :
      <RtlReader pages={paginas} currentPage={pagina} onNavigate={mover} prevChapter={null} />}
    <BotonAjustes visible onClick={() => abrir(true)} />
    <AjustesLectura abierto={ajustes} modo={modo} onModo={m => { cambiar(m); history.back(); }} onCerrar={() => abrir(false)} />
  </div>;
}
