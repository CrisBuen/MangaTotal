"use client";

import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { ImagenFuente } from "./ImagenFuente";
import { esImagenIkigai, extraerUrlSubyacente } from "@/lib/imagenFuenteNativa";
import { portadaOlympusVigente } from "@/lib/portadasOlympus";
import { fuenteNativaDisponible } from "@/lib/fuenteNativa";
import { retryThroughProxy } from "@/components/reader/pageImage";

const recuperadas = new Map<string, Promise<string | null>>();
let activas = 0;
const esperando: (() => void)[] = [];

export function recuperaPortadaGuardada(source: string) {
  return source === "ikigai" || source === "olympus";
}

/** Solo consulta metadatos públicos: jamás reimporta ni modifica la biblioteca. */
async function recuperar(source: string, id: string): Promise<string | null> {
  const clave = `${source}:${id}`;
  const anterior = recuperadas.get(clave);
  if (anterior) return anterior;
  const trabajo = (async () => {
    // Una biblioteca grande no debe disparar cientos de fichas simultáneas.
    if (activas >= 3) await new Promise<void>(resolve => esperando.push(resolve));
    else activas++;
    try {
      if (source === "ikigai") {
        const { portadaIkigai } = await import("@/lib/ikigai");
        return await portadaIkigai(id);
      }
      if (source === "olympus") {
        const { recuperarPortadaOlympus } = await import("@/lib/olympusCliente");
        return await recuperarPortadaOlympus(id);
      }
      const [codigo, slug, extra] = id.split("/");
      if (!codigo || !slug || extra) return null;
      const { serieLc } = await import("@/lib/leercapitulo");
      return (await serieLc(codigo, slug)).cover_url;
    } catch { return null; }
    finally {
      const siguiente = esperando.shift();
      if (siguiente) siguiente(); else activas--;
    }
  })();
  recuperadas.set(clave, trabajo);
  if (recuperadas.size > 256) recuperadas.delete(recuperadas.keys().next().value!);
  const url = await trabajo;
  if (!url && recuperadas.get(clave) === trabajo) recuperadas.delete(clave);
  return url;
}

type Props = ImgHTMLAttributes<HTMLImageElement> & { source: string; externalId: string };

export function PortadaExterna(props: Props) {
  // Evita que una respuesta tardía pinte la portada de otra tarjeta reutilizada.
  return <Portada key={`${props.source}:${props.externalId}:${props.src}`} {...props} />;
}

function Portada({ source, externalId, src, onError, ...props }: Props) {
  const [fallo, setFallo] = useState(false);
  const [actual, setActual] = useState<string | null>(null);
  // Hay obras importadas sin imagen y guardados que aún apuntan al CDN anterior.
  const heredada = source === "ikigai" && typeof src === "string" && esImagenIkigai(extraerUrlSubyacente(src));
  const [consultada, setConsultada] = useState(false);
  const necesitaFicha = recuperaPortadaGuardada(source) ? !src || heredada || fallo : source === "leercapitulo" && fallo;
  const elemento = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!necesitaFicha) return;
    let cancelado = false;
    const cargar = () => void recuperar(source, externalId).then(url => {
      if (!cancelado) {
        setActual(url);
        setConsultada(true);
      }
    });
    // También las portadas rotas fuera de pantalla esperan hasta ser visibles.
    const observer = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observer?.disconnect(); cargar(); }
    }, { rootMargin: "200px" }) : null;
    if (observer && elemento.current) observer.observe(elemento.current); else cargar();
    return () => { cancelado = true; observer?.disconnect(); };
  }, [necesitaFicha, source, externalId]);
  const portada = actual || (heredada && !consultada ? undefined : src);
  if (source === "olympus") {
    // El CDN actual entrega la imagen directamente al WebView. Si falla, las apps
    // consultan la portada vigente y la intentan una vez, incluso si conserva la URL.
    const url = typeof portada === "string" ? portadaOlympusVigente(extraerUrlSubyacente(portada)) : portada;
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...props} alt={props.alt} ref={elemento} key={consultada ? "consultada" : "guardada"} src={url} onError={e => {
      if (fuenteNativaDisponible()) setFallo(true);
      else retryThroughProxy(e.currentTarget);
      onError?.(e);
    }} />;
  }
  return <ImagenFuente {...props} ref={elemento} src={portada} onError={e => {
    setFallo(true); onError?.(e);
  }} />;
}
