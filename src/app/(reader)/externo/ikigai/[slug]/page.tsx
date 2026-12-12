"use client";

import { PortadaMovil } from "@/components/fuentes/PortadaMovil";

import Link from "next/link";
import { VolverFuente } from "@/components/library/VolverFuente";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AvisoFuente } from "@/components/fuentes/AvisoFuente";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { anotarHistorial } from "@/components/library/historial";
import { SaveExternalButton } from "@/components/library/SaveExternalButton";
import { useRefrescoSerie } from "@/components/library/useRefrescoSerie";
import { capituloLeido, estiloCapitulo, paginaCapitulo, useProgresoSerie } from "@/components/library/useProgresoSerie";
import { IKIGAI_NOMBRE, ikigaiDisponible, serieIkigai, lecturaIkigai } from "@/lib/ikigai";
import { normalizarClaveRuta, useEstadoFicha, useRestaurarScroll } from "@/lib/navegacionEstado";
import { BotonDescargaCapitulo } from "@/components/reader/BotonDescargaCapitulo";
import { BotonMigrar } from "@/components/library/BotonMigrar";
import { BotonFlotanteLectura } from "@/components/reader/BotonFlotanteLectura";

type Ficha = Awaited<ReturnType<typeof serieIkigai>>;

export default function SerieIkigaiPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = use(props.params);
  const router = useRouter();
  const pathname = usePathname() || `/externo/ikigai/${slug}`;
  const searchParamsStr = useSearchParams().toString();
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [estadoFicha, setEstadoFicha] = useEstadoFicha(`ikigai:${slug}`, { orden: "asc" });
  const orden = estadoFicha.orden === "desc" ? "desc" : "asc";
  const setOrden = (o: "asc" | "desc") => setEstadoFicha({ orden: o });
  const progreso = useProgresoSerie("ikigai", slug);
  const claveRuta = useMemo(() => normalizarClaveRuta(pathname, searchParamsStr), [pathname, searchParamsStr]);
  useRestaurarScroll(claveRuta, Boolean(ficha), true);

  const cargar = useCallback(async (fresco = false) => {
    if (!fresco) setError(null);
    try {
      setFicha(await serieIkigai(slug, fresco, fresco ? undefined : setFicha));
      setError(null);
    } catch (err) {
      if (fresco) throw err;
      setError(err);
    }
  }, [slug]);
  const refresco = useRefrescoSerie(() => cargar(true));

  useEffect(() => {
    if (!ikigaiDisponible()) {
      setError(new Error(IKIGAI_NOMBRE + " solo está disponible en la app de Android o de Windows"));
      return;
    }
    cargar();
  }, [cargar]);

  if (error) {
    return <AvisoFuente error={error} volverA="/explorar?fuente=ikigai" onReintentar={cargar} />;
  }

  if (!ficha) {
    return (
      <p className="py-20 text-center font-mono text-[13px] tracking-[0.08em] text-subtle">
        Cargando...
      </p>
    );
  }

  const capitulos = orden === "asc" ? ficha.capitulos : [...ficha.capitulos].reverse();

  // la misma serie sirve para guardarla y para anotarla en el historial
  const serieGuardable = {
    source: "ikigai" as const,
    external_id: slug,
    slug,
    title: ficha.title,
    cover_url: ficha.cover_url,
  };

  return (
    <div className="space-y-8" {...refresco.gesto}>
      {refresco.android && (refresco.refrescando || refresco.desplazamiento > 0) && (
        <div className="fixed left-1/2 top-4 z-[80] -translate-x-1/2 rounded-full border border-line bg-panel px-4 py-2 text-sm text-ink shadow-xl" role="status">
          <span className="mr-2 inline-block animate-spin">↻</span>Actualizando capítulos…
        </div>
      )}
      {refresco.aviso && <p className="text-sm text-subtle" role="status">{refresco.aviso}</p>}
      <VolverFuente
        href="/explorar?fuente=ikigai"
        className="inline-block font-mono text-[11px] font-bold tracking-[0.06em] text-subtle transition hover:text-accent-ink"
      >
        ← Explorar
      </VolverFuente>

      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="w-full shrink-0 sm:w-48">
          <div className="aspect-[2/3] overflow-hidden rounded-[10px] border border-line bg-[var(--surface-raised)]">
            {ficha.cover_url && (
              <PortadaMovil nativa
                src={ficha.cover_url}
                alt={ficha.title}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <h1 className="font-display text-3xl font-bold leading-[0.95] tracking-[-0.04em] text-ink sm:text-4xl">
              {ficha.title}
            </h1>
            <p className="mt-1 font-mono text-[13px] text-faint">
              {ficha.completa ? `${ficha.capitulos.length} capítulos` : "Cargando la lista completa de capítulos…"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SaveExternalButton serie={serieGuardable} />
            <a
              href={ficha.url_original}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-md border border-accent bg-[var(--accent-soft)] px-4 font-mono text-[11px] font-bold tracking-[0.06em] text-accent-ink transition hover:opacity-90"
            >
              Ver en {IKIGAI_NOMBRE} ↗
            </a>
            <BotonMigrar fuente="ikigai" externalId={slug} slug={slug} titulo={ficha.title} />
          </div>

          {ficha.generos.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {ficha.generos.map((g) => (
                <span
                  key={g}
                  className="rounded-full border border-line bg-[var(--surface-raised)] px-3 py-1 text-[13px] text-subtle"
                >
                  {g}
                </span>
              ))}
            </div>
          )}

          {ficha.description && (
            <p className="max-w-3xl whitespace-pre-line text-sm leading-6 text-subtle">
              {ficha.description}
            </p>
          )}
        </div>
      </div>

      <section>
        <div className="cap-cabecera">
          <h2>Capítulos <span>{capitulos.length}</span></h2>
          <div className="cap-acciones">
            {!refresco.android && (
              <button type="button" onClick={refresco.refrescar} disabled={refresco.refrescando} className="cap-actualizar"
                aria-label={refresco.refrescando ? "Actualizando…" : "Actualizar capítulos"}>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 5v6h-6M20 11a8 8 0 1 0-1.6 6" />
                </svg>
                <span>{refresco.refrescando ? "Actualizando…" : "Actualizar"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setOrden(orden === "asc" ? "desc" : "asc")}
              className="cap-orden"
              aria-label={orden === "asc" ? "Ordenar del último al primero" : "Ordenar del primero al último"}
            >
              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={orden === "asc" ? "M6 20V4m-4 4 4-4 4 4M13 6h3m-3 6h5m-5 6h8" : "M6 4v16m-4-4 4 4 4-4M13 6h8m-8 6h5m-5 6h3"} />
              </svg>
              {orden === "asc" ? "Más antiguos" : "Más recientes"}
            </button>
          </div>
        </div>
        <ul className="cap-lista">
          {capitulos.map((c) => (
            <li key={c.id}>
              <div
                className={`cap-fila ${estiloCapitulo(
                  c.id === progreso.ultimoId,
                  capituloLeido(progreso, String(c.id), c.numero)
                )}`}
              >
                <Link
                  onClick={async (event) => {
                    const registro = {
                      ...serieGuardable,
                      last_chapter_id: String(c.id),
                      last_chapter_name: String(c.numero ?? c.id),
                    };

                    if (
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey ||
                      event.button !== 0
                    ) {
                      void anotarHistorial(registro);
                      return;
                    }

                    event.preventDefault();
                    const destino = event.currentTarget.getAttribute("href")!;
                    await anotarHistorial(registro);
                    router.push(destino);
                  }}
                  href={`/leer-externo/ikigai/${c.id}?slug=${slug}${paginaCapitulo(progreso, String(c.id)) ? "&" + paginaCapitulo(progreso, String(c.id)) : ""}`}
                  className="cap-enlace"
                >
                  <p className="cap-titulo">
                    Capítulo {c.numero ?? "?"}
                    {c.id === progreso.ultimoId && (
                      <span className="cap-marca">
                        vas por acá
                      </span>
                    )}
                  </p>
                  {c.fecha && (
                    <p className="cap-detalle">
                      {c.fecha}
                    </p>
                  )}
                </Link>

                <BotonDescargaCapitulo
                  fuente="Ikigai"
                  serieNombre={ficha.title}
                  capituloNombre={`Capítulo ${c.numero ?? c.id}`}
                  obtenerPaginas={async () => {
                    const res = await lecturaIkigai(c.id, slug);
                    return res.cap.paginas || [];
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <p className="border-t border-line pt-6 text-center font-mono text-[11px] tracking-[0.06em] text-subtle">
        Traducido por{" "}
        <a
          href={ficha.url_original}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent-ink hover:underline"
        >
          {IKIGAI_NOMBRE}
        </a>
        , publicado con su permiso
      </p>

      <BotonFlotanteLectura
        source="ikigai"
        externalId={slug}
        slug={slug}
        title={ficha.title}
        coverUrl={ficha.cover_url}
        capitulos={ficha.capitulos.map((c) => ({ id: c.id, name: c.numero }))}
        cargando={!ficha}
      />
    </div>
  );
}
