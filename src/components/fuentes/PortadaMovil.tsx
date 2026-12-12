"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type ImgHTMLAttributes } from "react";
import { isAndroidApp } from "@/lib/appVersion";
import { clavePortada, portadaLocal } from "@/lib/cachePortadas";
import { ImagenFuente, normalizarSrcImagen } from "./ImagenFuente";

type Props = ImgHTMLAttributes<HTMLImageElement> & { nativa?: boolean };
const sinEventos = () => () => {};
const servidor = () => false;

export const PortadaMovil = forwardRef<HTMLImageElement, Props>(function PortadaMovil(props, ref) {
  const android = useSyncExternalStore(sinEventos, isAndroidApp, servidor);
  const src = android && props.nativa ? normalizarSrcImagen(props.src) : props.src;
  const url = android && typeof src === "string" ? clavePortada(src) : null;
  const { nativa, ...imagen } = props;
  const Original = nativa ? ImagenFuente : ImagenDirecta;
  if (!url) return <Original {...imagen} ref={ref} />;
  return <PortadaLocal key={url} {...props} url={url} ref={ref} />;
});

const ImagenDirecta = forwardRef<HTMLImageElement, Props>(function ImagenDirecta(props, ref) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} alt={props.alt} ref={ref} />;
});

const PortadaLocal = forwardRef<HTMLImageElement, Props & { url: string }>(function PortadaLocal(
  { url, nativa, src, loading, ...props }, ref
) {
  const elemento = useRef<HTMLImageElement>(null);
  useImperativeHandle(ref, () => elemento.current!);
  const [local, cambiar] = useState<string | null>();
  useEffect(() => {
    let control: AbortController | undefined;
    let objeto: string | undefined;
    const cargar = async () => {
      if (control) return;
      control = new AbortController();
      const { signal } = control;
      const blob = await portadaLocal(url, signal).catch(() => null);
      if (signal.aborted) return;
      visor?.disconnect();
      if (blob) objeto = URL.createObjectURL(blob);
      cambiar(objeto ?? null);
    };
    const visor = loading === "lazy" && typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(entradas => {
          if (entradas[entradas.length - 1]?.isIntersecting) void cargar();
          else {
            control?.abort();
            control = undefined;
          }
        }, { rootMargin: "450px" })
      : null;
    if (visor && elemento.current) visor.observe(elemento.current);
    else void cargar();
    return () => {
      visor?.disconnect();
      control?.abort();
      if (objeto) URL.revokeObjectURL(objeto);
    };
  }, [url, loading]);

  const Original = nativa ? ImagenFuente : ImagenDirecta;
  if (local === null) return <Original {...props} ref={elemento} loading={loading} src={src} />;
  return <ImagenDirecta {...props} ref={elemento} loading={loading} decoding="async"
    src={local} aria-busy={!local || undefined} onError={() => cambiar(null)} />;
});
