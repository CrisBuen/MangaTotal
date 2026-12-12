"use client";

import { PortadaMovil } from "@/components/fuentes/PortadaMovil";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { VolverFuente } from "@/components/library/VolverFuente";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { AvisoFuente } from "@/components/fuentes/AvisoFuente";
import { anotarHistorial } from "@/components/library/historial";
import { SaveExternalButton } from "@/components/library/SaveExternalButton";
import { useRefrescoSerie } from "@/components/library/useRefrescoSerie";
import { capituloLeido, estiloCapitulo, paginaCapitulo, useProgresoSerie } from "@/components/library/useProgresoSerie";
import { CW_NOMBRE, CW_WEB, imagenCw, serieCw, type FichaCw } from "@/lib/catharsis";
import { normalizarClaveRuta, useEstadoFicha, useRestaurarScroll } from "@/lib/navegacionEstado";
import { BotonDescargaCapitulo } from "@/components/reader/BotonDescargaCapitulo";
import { BotonMigrar } from "@/components/library/BotonMigrar";
import { BotonFlotanteLectura } from "@/components/reader/BotonFlotanteLectura";
import { cargarConCacheAndroid } from "@/lib/androidCache";

/**
 * Ficha de una serie de Catharsis World.
 *
 * Catharsis no publica sinopsis ni géneros, así que la página se apoya en lo
 * único que da de verdad: la portada y una lista de capítulos que a veces
 * pasa de los doscientos. Por eso van en rejilla de números y no en filas —
 * con 269 capítulos, una lista larga no se recorre, se sufre.
 */
export default function SerieCwPage(props: { params: Promise<{ id: string }> }) {
  const { id } = use(props.params);
  const pathname = usePathname() || `/externo/catharsis/${id}`;
  const searchParamsStr = useSearchParams().toString();

  const [ficha, setFicha] = useState<FichaCw | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [estadoFicha, setEstadoFicha] = useEstadoFicha(`catharsis:${id}`, { orden: "desc" });
  const orden = estadoFicha.orden === "asc" ? "asc" : "desc";
  const setOrden = (o: "asc" | "desc") => setEstadoFicha({ orden: o });

  const progreso = useProgresoSerie("catharsis", id);
  const claveRuta = useMemo(() => normalizarClaveRuta(pathname, searchParamsStr), [pathname, searchParamsStr]);
  useRestaurarScroll(claveRuta, Boolean(ficha), true);

  const cargar = useCallback(
    async (fresco = false) => {
      if (!fresco) setError(null);
      try {
        const data = await cargarConCacheAndroid<FichaCw>(
          `ficha:catharsis:${id}`,
          () => serieCw(id, fresco),
          {
            publicCache: true,
            force: fresco,
            freshForMs: 5 * 60 * 1000,
            maxAgeMs: 24 * 60 * 60 * 1000,
            onCached: (guardado) => {
              setFicha(guardado);
              setError(null);
            },
          }
        );
        setFicha(data);
        setError(null);
      } catch (err) {
        if (fresco) throw err;
        setError(err);
      }
    },
    [id]
  );
  const refresco = useRefrescoSerie(() => cargar(true));

  useEffect(() => {
    cargar();
  }, [cargar]);

  if (error) {
    return <AvisoFuente error={error} volverA="/explorar?fuente=catharsis" onReintentar={() => cargar()} />;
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
    source: "catharsis" as const,
    external_id: id,
    title: ficha.nombre,
    cover_url: ficha.portada ? imagenCw(ficha.portada, 400) : null,
  };
  const primero = ficha.capitulos[0];
  const continuar =
    ficha.capitulos.find((c) => c.id === progreso.ultimoId) ??
    (progreso.ultimoNumero !== null
      ? ficha.capitulos.find((c) => c.numero === progreso.ultimoNumero)
      : progreso.ultimoNombre
        ? ficha.capitulos.find((c) => c.etiqueta === progreso.ultimoNombre)
        : undefined);
  const arranque = continuar ?? primero;

  const hrefCapitulo = (capId: string) => {
    const extra = paginaCapitulo(progreso, capId);
    return `/leer-externo/catharsis/${capId}?serie=${id}${extra ? `&${extra}` : ""}`;
  };

  return (
    <div className="space-y-10" {...refresco.gesto}>
      {refresco.android && (refresco.refrescando || refresco.desplazamiento > 0) && (
        <div className="fixed left-1/2 top-4 z-[80] -translate-x-1/2 rounded-full border border-line bg-panel px-4 py-2 text-sm text-ink shadow-xl" role="status">
          <span className="mr-2 inline-block animate-spin">↻</span>Actualizando capítulos…
        </div>
      )}
      {refresco.aviso && <p className="text-sm text-subtle" role="status">{refresco.aviso}</p>}
<VolverFuente
        href="/explorar?fuente=catharsis"
        className="inline-block font-mono text-[11px] font-bold tracking-[0.06em] text-subtle transition hover:text-accent-ink"
      >
        ← Explorar
      </VolverFuente>

      {/* cabecera: portada grande y lo poco que la fuente publica de la serie */}
      <header className="flex flex-col gap-8 sm:flex-row">
        <div className="mx-auto w-44 shrink-0 sm:mx-0 sm:w-56">
          <div className="aspect-[2/3] overflow-hidden rounded-[10px] border border-line bg-[var(--surface-raised)]">
            {ficha.portada && (
              <PortadaMovil
                src={imagenCw(ficha.portada, 400)}
                alt={ficha.nombre}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-6">
          <div>
            <p className="font-mono text-[11px] font-bold tracking-[0.08em] text-accent-ink">
              {CW_NOMBRE}
            </p>
            <h1 className="mt-3 font-display text-4xl font-bold leading-[0.95] text-ink sm:text-5xl">
              {ficha.nombre}
            </h1>
            <p className="mt-4 font-mono text-[11px] tracking-[0.06em] text-subtle">
              {ficha.capitulos.length} {ficha.capitulos.length === 1 ? "capítulo" : "capítulos"}
              {progreso.ultimoNumero !== null && ` · vas por el ${progreso.ultimoNumero}`}
              {ficha.estado && ` · ${ficha.estado}`}
            </p>
            {ficha.generos && ficha.generos.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {ficha.generos.map((g) => (
                  <span
                    key={g}
                    className="rounded bg-[var(--surface-raised)] px-2 py-0.5 font-mono text-[10px] font-semibold text-subtle"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}
            {ficha.descripcion && (
              <p className="mt-3 text-sm text-subtle line-clamp-3 leading-relaxed">
                {ficha.descripcion}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {arranque && (
              <Link
                onClick={() =>
                  anotarHistorial({
                    ...serieGuardable,
                    last_chapter_id: String(arranque.id),
                    last_chapter_name: String(arranque.etiqueta),
                  })
                }
                href={hrefCapitulo(arranque.id)}
                className="inline-flex min-h-11 items-center rounded-md border border-accent bg-accent px-5 font-mono text-[11px] font-bold tracking-[0.06em] text-[var(--on-accent)]  transition hover:bg-[var(--accent-hover)]"
              >
                {continuar ? `Seguir en el ${continuar.etiqueta}` : "Empezar a leer"}
              </Link>
            )}

            <SaveExternalButton serie={serieGuardable} />
            <a
              href={ficha.slug || ficha.v3Id ? `${CW_WEB}/manga/${ficha.slug ?? ficha.v3Id}` : CW_WEB}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex min-h-11 items-center rounded-md border border-accent bg-[var(--accent-soft)] px-4 font-mono text-[11px] font-bold tracking-[0.06em] text-accent-ink transition hover:opacity-90"
            >
              Ver en {CW_NOMBRE} ↗
            </a>
            <BotonMigrar fuente="catharsis" externalId={id} slug={id} titulo={ficha.nombre} />

          </div>
        </div>
      </header>

      {/* capítulos: rejilla de números, que es como se recorre una serie larga */}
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

        {capitulos.length === 0 ? (
          <p className="py-12 text-center text-sm text-subtle">
            Esta serie todavía no tiene capítulos publicados.
          </p>
        ) : (
          <div className="cap-cuadricula grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {capitulos.map((c) => {
              const esActual =
                c.id === progreso.ultimoId ||
                (progreso.ultimoNumero !== null && c.numero === progreso.ultimoNumero);
              const esLeido = capituloLeido(progreso, String(c.id), c.numero);

              return (
                <div
                  key={c.id}
                  className={`group relative flex min-h-11 items-center justify-between rounded-md border border-line bg-panel px-2 text-sm font-bold tabular-nums transition hover:border-line-strong ${estiloCapitulo(
                    esActual,
                    esLeido
                  )}`}
                >
                  <Link
                    onClick={() =>
                      anotarHistorial({
                        ...serieGuardable,
                        last_chapter_id: String(c.id),
                        last_chapter_name: String(c.etiqueta),
                      })
                    }
                    href={hrefCapitulo(c.id)}
                    title={`Capítulo ${c.etiqueta}`}
                    className="flex-1 text-center truncate hover:text-accent-ink transition"
                  >
                    {c.etiqueta}
                  </Link>

                  <BotonDescargaCapitulo
                    fuente="Catharsis"
                    serieNombre={ficha.nombre}
                    capituloNombre={`Capítulo ${c.etiqueta}`}
                    className="!h-6 !w-6 scale-90 opacity-70 group-hover:opacity-100"
                    obtenerPaginas={async () => {
                      const { paginasCw, imagenCw } = await import("@/lib/catharsis");
                      const cap = await paginasCw(c.id, false, id);
                      return cap.paginas.map((p) => imagenCw(p.id));
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>

      <p className="border-t border-line pt-6 text-[13px] text-subtle">
        Publicado por{" "}
        <a
          href={ficha.slug || ficha.v3Id ? `${CW_WEB}/manga/${ficha.slug ?? ficha.v3Id}` : CW_WEB}
          target="_blank"
          rel="noreferrer noopener"
          className="text-accent-ink hover:underline"
        >
          {CW_NOMBRE}
        </a>
        , integrada con su permiso. Si te gusta la serie, pasá por su sitio.
      </p>

      <BotonFlotanteLectura
        source="catharsis"
        externalId={id}
        title={ficha.nombre}
        coverUrl={ficha.portada ? imagenCw(ficha.portada, 400) : null}
        capitulos={ficha.capitulos.map((c) => ({ id: c.id, name: c.etiqueta, number: c.numero }))}
        cargando={!ficha}
      />
    </div>
  );
}
