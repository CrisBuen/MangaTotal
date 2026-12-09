export interface CapituloMigrable {
  id: string;
  nombre: string;
  numero?: string | number | null;
  versiones?: string[];
}

export interface Equivalencia { origen: string; destino: string; nombre: string }

function clave(capitulo: CapituloMigrable) {
  const texto = String(capitulo.numero ?? capitulo.nombre).trim().toLowerCase();
  const numero = /^(?:cap(?:[íi]tulo)?\.?\s*)?(\d+(?:[.,]\d+)?)$/.exec(texto);
  return numero ? String(Number(numero[1].replace(",", "."))) : texto;
}

export function emparejarCapitulos(origen: CapituloMigrable[], destino: CapituloMigrable[]) {
  const porNombre = new Map<string, CapituloMigrable | null>();
  for (const cap of destino) {
    const k = clave(cap);
    porNombre.set(k, porNombre.has(k) ? null : cap);
  }
  const mapa = new Map<string, Equivalencia>();
  for (const cap of origen) {
    const par = porNombre.get(clave(cap));
    if (!par || !clave(cap)) continue;
    for (const id of [cap.id, ...(cap.versiones ?? [])]) {
      mapa.set(id, { origen: id, destino: par.id, nombre: par.nombre });
    }
  }
  return mapa;
}

export async function capitulosParaMigrar(source: string, id: string, slug?: string | null, tipo?: string | null): Promise<CapituloMigrable[]> {
  const partes = id.split("/");
  switch (source) {
    case "ikigai": {
      const { serieIkigai } = await import("./ikigai");
      return (await serieIkigai(id)).capitulos.map(c => ({ id: String(c.id), nombre: String(c.numero) }));
    }
    case "leercapitulo": {
      const { serieLc } = await import("./leercapitulo");
      return (await serieLc(partes[0], partes[1])).capitulos.map(c => ({ id: String(c.numero ?? c.id), nombre: String(c.numero ?? c.id) }));
    }
    case "tmo": {
      const { serieTmo } = await import("./zonatmo");
      return (await serieTmo(partes[0], partes[1], partes[2])).capitulos.map(c => ({ id: String(c.id), nombre: String(c.numero) }));
    }
    case "catharsis": {
      const { serieCw } = await import("./catharsis");
      return (await serieCw(id)).capitulos.map(c => ({ id: c.id, nombre: c.etiqueta, numero: c.numero }));
    }
    case "olympus": {
      const { pedirSerieOlympus } = await import("./olympusCliente");
      return (await pedirSerieOlympus(slug || id, false, undefined, tipo ?? undefined)).chapters.map(c => ({ id: String(c.id), nombre: String(c.name) }));
    }
    case "mangadex": {
      const res = await fetch(`/api/externo/series/${encodeURIComponent(id)}?lang=es`);
      if (!res.ok) throw new Error("No se pudieron consultar los capítulos de MangaDex.");
      const { chapters }: { chapters: { number: string | null; chosen: { id: string; title?: string }; versions: { id: string }[] }[] } = await res.json();
      return chapters.map(c => ({ id: c.chosen.id, nombre: c.number ?? c.chosen.title ?? "", versiones: c.versions.map(v => v.id) }));
    }
    case "hitomi":
    case "ehentai":
      return [{ id, nombre: "Capítulo Completo" }];
    default: throw new Error("Fuente de lectura desconocida.");
  }
}
