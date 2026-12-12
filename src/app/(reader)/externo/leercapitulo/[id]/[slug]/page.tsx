"use client";

import { PortadaMovil } from "@/components/fuentes/PortadaMovil";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { VolverFuente } from "@/components/library/VolverFuente";
import { AvisoFuente } from "@/components/fuentes/AvisoFuente";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { anotarHistorial } from "@/components/library/historial";
import { SaveExternalButton } from "@/components/library/SaveExternalButton";
import { useRefrescoSerie } from "@/components/library/useRefrescoSerie";
import { capituloLeido, estiloCapitulo, paginaCapitulo, useProgresoSerie } from "@/components/library/useProgresoSerie";
import { LC_NOMBRE, serieLc, paginasLc } from "@/lib/leercapitulo";
import { cargarConCacheAndroid, guardarCacheAndroid } from "@/lib/androidCache";
import { normalizarClaveRuta, useEstadoFicha, useRestaurarScroll } from "@/lib/navegacionEstado";
import { BotonDescargaCapitulo } from "@/components/reader/BotonDescargaCapitulo";
import { BotonMigrar } from "@/components/library/BotonMigrar";
import { BotonFlotanteLectura } from "@/components/reader/BotonFlotanteLectura";

type Ficha = Awaited<ReturnType<typeof serieLc>>;

export default function SerieLcPage(props: {
  params: Promise<{ id: string; slug: string }>;
}) {
  const { id, slug } = use(props.params);
  const pathname = usePathname() || `/externo/leercapitulo/${id}/${slug}`;
  const searchParamsStr = useSearchParams().toString();
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [estadoFicha, setEstadoFicha] = useEstadoFicha(`leercapitulo:${id}:${slug}`, { orden: "desc" });
  const orden = estadoFicha.orden === "asc" ? "asc" : "desc";
  const setOrden = (o: "asc" | "desc") => setEstadoFicha({ orden: o });
  const progreso = useProgresoSerie("leercapitulo", `${id}/${slug}`);
  const claveRuta = useMemo(() => normalizarClaveRuta(pathname, searchParamsStr), [pathname, searchParamsStr]);
  useRestaurarScroll(claveRuta, Boolean(ficha), true);

  const cargar = useCallback(async (fresco = false) => {
    if (!fresco) setError(null);
    const clave = `leercapitulo:ficha:v3:${id}/${slug}`;
    try {
      const resultado = fresco
        ? await serieLc(id, slug, true)
        : await cargarConCacheAndroid(clave, () => serieLc(id, slug), {
            publicCache: true,
            freshForMs: 3 * 60_000,
            maxAgeMs: 24 * 60 * 60_000,
            onCached: setFicha,
          });
      if (fresco) await guardarCacheAndroid(clave, resultado, { publicCache: true });
      setFicha(resultado);
      setError(null);
    } catch (err) {
      if (fresco) throw err;
      setError(err);
    }
  }, [id, slug]);
  const refresco = useRefrescoSerie(() => cargar(true));

  useEffect(() => {
    cargar();
  }, [cargar]);

  if (error) {
    return <AvisoFuente error={error} volverA="/explorar?fuente=leercapitulo" onReintentar={cargar} />;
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
    source: "leercapitulo" as const,
    external_id: `${id}/${slug}`,
    slug,
    title: ficha.title,
    cover_url: ficha.cover_url,
    type: ficha.tipo ?? "normal",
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
        href="/explorar?fuente=leercapitulo"
        className="inline-block font-mono text-[11px] font-bold tracking-[0.06em] text-subtle transition hover:text-accent-ink"
      >
        ← Explorar
      </VolverFuente>

      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="w-full shrink-0 sm:w-48">
          <div className="aspect-[2/3] overflow-hidden rounded-[10px] border border-line bg-[var(--surface-raised)]">
            {ficha.cover_url && (
              <PortadaMovil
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
              {[ficha.tipo, ficha.estado, `${ficha.capitulos.length} capítulos`]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {ficha.titulosAlternativos && (
              <p className="mt-1 text-[13px] italic text-subtle">{ficha.titulosAlternativos}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SaveExternalButton serie={serieGuardable} />
            <a
              href={ficha.url_original}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-md border border-accent bg-[var(--accent-soft)] px-4 font-mono text-[11px] font-bold tracking-[0.06em] text-accent-ink transition hover:opacity-90"
            >
              Ver en {LC_NOMBRE} ↗
            </a>
            <BotonMigrar
              fuente="leercapitulo"
              externalId={`${id}/${slug}`}
              slug={slug}
              titulo={ficha.title}
            />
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
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold tracking-[-0.03em] text-ink">
            Capítulos
          </h2>
          <div className="flex items-center gap-2">
          {!refresco.android && <button type="button" onClick={refresco.refrescar} disabled={refresco.refrescando}
            className="rounded-md border border-line px-3 py-2 font-mono text-[11px] font-bold text-subtle disabled:opacity-60">
            {refresco.refrescando ? "Actualizando…" : "↻ Actualizar"}
          </button>}
          <button
            onClick={() => setOrden(orden === "asc" ? "desc" : "asc")}
            className="rounded-md border border-line px-3 py-2 font-mono text-[11px] font-bold tracking-[0.06em] text-subtle transition hover:border-line-strong hover:text-ink"
          >
            {orden === "asc" ? "Del 1 al último ↑" : "Del último al 1 ↓"}
          </button>
          </div>
        </div>

        <ul className="divide-y divide-line overflow-hidden rounded-[10px] border border-line">
          {capitulos.map((c) => (
            <li key={c.id}>
              <div
                className={`flex items-center gap-3 px-5 py-3.5 transition hover:bg-[var(--surface-raised)] ${estiloCapitulo(
                  c.numero === progreso.ultimoId,
                  capituloLeido(progreso, String(c.numero), c.numero)
                )}`}
              >
                <Link
                  onClick={() =>
                    anotarHistorial({
                      ...serieGuardable,
                      last_chapter_id: String(c.numero),
                      last_chapter_name: String(c.numero),
                    })
                  }
                  href={`/leer-externo/leercapitulo/${c.numero}?serie=${encodeURIComponent(id)}&slug=${encodeURIComponent(slug)}${paginaCapitulo(progreso, String(c.numero)) ? "&" + paginaCapitulo(progreso, String(c.numero)) : ""}`}
                  className="min-w-0 flex-1"
                >
                  <p className="truncate text-sm font-semibold text-ink">
                    {c.titulo ?? `Capítulo ${c.numero}`}
                    {c.numero === progreso.ultimoId && (
                      <span className="ml-2 font-mono text-[11px] tracking-[0.1em] text-accent-ink">
                        vas por acá
                      </span>
                    )}
                  </p>
                </Link>

                <BotonDescargaCapitulo
                  fuente="LeerCapítulo"
                  serieNombre={ficha.title}
                  capituloNombre={`Capítulo ${c.numero ?? c.id}`}
                  obtenerPaginas={async () => {
                    const num = c.numero ?? c.id;
                    const cap = await paginasLc(ficha.id, ficha.slug, num);
                    return cap.paginas || [];
                  }}
                />

                <Link
                  onClick={() =>
                    anotarHistorial({
                      ...serieGuardable,
                      last_chapter_id: String(c.numero),
                      last_chapter_name: String(c.numero),
                    })
                  }
                  href={`/leer-externo/leercapitulo/${c.numero}?serie=${encodeURIComponent(id)}&slug=${encodeURIComponent(slug)}${paginaCapitulo(progreso, String(c.numero)) ? "&" + paginaCapitulo(progreso, String(c.numero)) : ""}`}
                  className="shrink-0 font-mono text-[11px] tracking-[0.1em] text-accent-ink"
                >
                  Leer →
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <p className="border-t border-line pt-6 text-center font-mono text-[11px] tracking-[0.06em] text-subtle">
        Serie y capítulos de{" "}
        <a
          href={ficha.url_original}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent-ink hover:underline"
        >
          {LC_NOMBRE}
        </a>
        , publicados con su permiso
      </p>

      <BotonFlotanteLectura
        source="leercapitulo"
        externalId={`${id}/${slug}`}
        slug={slug}
        title={ficha.title}
        coverUrl={ficha.cover_url}
        type={ficha.tipo}
        capitulos={capitulos.map((c) => ({
          id: String(c.numero ?? c.id),
          name: String(c.numero ?? c.id),
        }))}
        cargando={!ficha}
      />
    </div>
  );
}
