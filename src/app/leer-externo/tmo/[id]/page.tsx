"use client";

import { AvisoFuente } from "@/components/fuentes/AvisoFuente";
import { use, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { OlympusReader } from "@/components/reader/OlympusReader";
import { TMO_NOMBRE, capituloTmo } from "@/lib/zonatmo";
import { cargarConCacheAndroid } from "@/lib/androidCache";
import { abrirCapitulo, prepararCapitulo } from "@/lib/capituloMovil";

type Capitulo = Awaited<ReturnType<typeof capituloTmo>>;

/**
 * Lector de ZonaTMO. Su API entrega el capítulo anterior y el siguiente junto
 * con las páginas, así que no hace falta releer la ficha de la serie.
 */
export default function LeerTmoPage(props: { params: Promise<{ id: string }> }) {
  const { id: slugCapitulo } = use(props.params);
  const params = useSearchParams();
  const tipo = params.get("tipo") ?? "manga";
  const serieId = params.get("id") ?? "";
  const slug = params.get("slug") ?? "";

  const [capitulo, setCapitulo] = useState<Capitulo | null>(null);
  const [error, setError] = useState<unknown>(null);

  const cargar = useCallback(async () => {
    setError(null);
    setCapitulo(null);
    try {
      const cap = await cargarConCacheAndroid<Capitulo>(
        `capitulo:tmo:${slug}:${slugCapitulo}`,
        () => abrirCapitulo(`tmo:${slug}:${slugCapitulo}`, () => capituloTmo(slug, slugCapitulo)),
        {
          publicCache: true,
          freshForMs: 5 * 60 * 1000,
          maxAgeMs: 60 * 60 * 1000,
          onCached: (guardado) => {
            if (guardado.paginas.length > 0) setCapitulo(guardado);
          },
        }
      );
      if (cap.paginas.length === 0) throw new Error("Este capítulo no tiene páginas");
      setCapitulo(cap);
    } catch (err) {
      setError(err);
    }
  }, [slug, slugCapitulo]);

  useEffect(() => {
    if (!slug) {
      setError(new Error("Falta la serie de este capítulo. Abrilo desde su ficha."));
      return;
    }
    cargar();
  }, [cargar, slug]);

  const volver = serieId ? `/externo/tmo/${tipo}/${serieId}/${slug}` : "/explorar";

  if (error) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24">
        <AvisoFuente
          error={error}
          volverA={volver}
          volverTexto="Volver"
          onReintentar={cargar}
        />
      </div>
    );
  }

  if (!capitulo) {
    return (
      <p className="py-24 text-center font-mono text-[13px] tracking-[0.08em] text-subtle">
        Cargando capítulo...
      </p>
    );
  }

  return (
    <OlympusReader
      key={`${slug}:${slugCapitulo}`}
      chapter={{
        id: slugCapitulo,
        name: capitulo.numero ?? "",
        urlOriginal: capitulo.url_original,
      }}
      serie={{
        slug: `${tipo}/${serieId}/${slug}`,
        tipo: "tmo",
        urlOriginal: `${capitulo.url_original.split("/").slice(0, -2).join("/")}/`,
      }}
      grupo={TMO_NOMBRE}
      pages={capitulo.paginas.map((url, i) => ({
        pageNumber: i + 1,
        url,
        width: 0,
        height: 0,
      }))}
      prevChapter={
        capitulo.anterior
          ? { id: capitulo.anterior.id, name: capitulo.anterior.numero ?? "" }
          : null
      }
      nextChapter={
        capitulo.siguiente
          ? { id: capitulo.siguiente.id, name: capitulo.siguiente.numero ?? "" }
          : null
      }
      initialMode={capitulo.derechaAIzquierda ? "rtl" : "cascade"}
      initialPage={Number(params.get("page")) || 1}
      source="tmo"
      prepararSiguiente={async () => {
        const id = capitulo.siguiente?.id;
        if (!id) return;
        const cap = await prepararCapitulo(`tmo:${slug}:${id}`, () => capituloTmo(slug, id, true));
        return cap.paginas[0];
      }}
      hrefVolver={volver}
      hrefCapitulo={(capId) => `/leer-externo/tmo/${capId}?tipo=${tipo}&id=${serieId}&slug=${slug}`}
    />
  );
}
