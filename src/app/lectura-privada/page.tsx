import { notFound } from "next/navigation";
import { fuentePrivada } from "@/lib/fuentePrivada";
import { catalogo, ficha } from "@/lib/codearc";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import Marcador from "./Marcador";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

type Params = { obra?: string; p?: string; q?: string; continuar?: string };
const error = <p role="alert">No se pudo cargar Code Arc. Volvé a intentarlo en unos minutos.</p>;

async function Ficha({ base, id, continuar }: { base: string; id: string; continuar: boolean }) {
  const usuario = await getSessionUser();
  if (!usuario || !/^\d{6,9}$/.test(id)) notFound();
  const cuenta = usuario.id;
  const llave = { userId: cuenta, source: "codearc", externalId: id };
  const where = { userId_source_externalId: llave };
  const [obra, fila] = await Promise.all([
    ficha(base, id).catch(() => null),
    db.externalSeries.findUnique({ where, include: { chapterProgress: true } }),
  ]);
  if (!obra) return error;
  const { titulo, imagen, capitulos } = obra;
  const paginas = new Map(fila?.chapterProgress.map(c => [c.chapterId, c.pageNumber]));
  const numeros = capitulos.map(c => c.numero);
  const ultimo = fila?.lastChapterId && numeros.includes(fila.lastChapterId) ? fila.lastChapterId : undefined;

  async function cambiar(accion: "agregar" | "quitar" | "avance", numero?: string, pagina?: number) {
    "use server";
    if (!await fuentePrivada() || (await getSessionUser())?.id !== cuenta) notFound();
    if (accion === "quitar") {
      await db.externalSeries.updateMany({ where: llave, data: { saved: false } });
      return;
    }
    const datos = { title: titulo, coverUrl: imagen, type: "adult", slug: id };
    if (accion === "agregar") {
      await db.externalSeries.upsert({ where, create: { ...llave, ...datos, saved: true }, update: { ...datos, saved: true } });
      return;
    }
    if (accion !== "avance" || !numero || !numeros.includes(numero) || !pagina ||
        !Number.isInteger(pagina) || pagina < 1 || pagina > 9999) throw new Error("Marcador inválido");
    const avance = { ...datos, lastChapterId: numero, lastChapterName: numero, lastPageNumber: pagina };
    await db.$transaction(async tx => {
      const serie = await tx.externalSeries.upsert({ where, create: { ...llave, ...avance, saved: false }, update: avance });
      const cap = { externalSeriesId: serie.id, chapterId: numero };
      await tx.externalChapterProgress.upsert({
        where: { externalSeriesId_chapterId: cap },
        create: { ...cap, pageNumber: pagina }, update: { pageNumber: pagina },
      });
    });
  }

  return <article className="mx-auto max-w-xl space-y-5 has-[[data-lector-local]]:max-w-3xl has-[[data-lector-local]]:[&>div:first-child]:hidden">
    <div className="flex items-center gap-4">
      {imagen && <img className="w-24 rounded-xl" src={imagen} alt="" referrerPolicy="no-referrer" />}
      <div><h2 className="text-xl font-bold">{titulo}</h2><p className="text-sm text-subtle">{capitulos.length} capítulos</p></div>
    </div>
    <Marcador key={id} continuar={continuar} id={id} base={base} cuenta={cuenta} guardada={!!fila?.saved} ultimo={ultimo}
      capitulos={capitulos.map(c => ({ ...c, pagina: paginas.get(c.numero) }))} cambiar={cambiar} />
  </article>;
}

async function Catalogo({ base, params }: { base: string; params: Params }) {
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const p = Math.min(9999, Math.max(1, Math.floor(Number(params.p) || 1)));
  const lista = await catalogo(base, q, p).catch(() => null);
  const enlace = (n: number) => "?q=" + encodeURIComponent(q) + "&p=" + n;
  return <>
    <form className="mb-6 flex gap-2">
      <input className="min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3" name="q" defaultValue={q} maxLength={100} placeholder="Buscar obra…" aria-label="Buscar obra" />
      <button className="min-h-11 rounded-xl bg-violet-700 px-4 text-white">Buscar</button>
    </form>
    {!lista ? error : !lista.obras.length ? <p>Sin resultados.</p> : <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
        {lista.obras.map(o => <a key={o.id} href={"?obra=" + o.id} className="text-sm font-semibold">
          {o.imagen && <img src={o.imagen} alt="" loading="lazy" referrerPolicy="no-referrer" className="mb-2 aspect-[2/3] w-full rounded-xl object-cover" />}
          {o.titulo}
        </a>)}
      </div>
      <nav className="flex justify-center gap-5 py-6 text-accent-ink">
        {p > 1 && <a href={enlace(p - 1)}>← Anterior</a>}
        {p} / {lista.paginas}
        {p < lista.paginas && <a href={enlace(p + 1)}>Siguiente →</a>}
      </nav>
    </>}
  </>;
}

export default async function LecturaPrivada({ searchParams }: { searchParams: Promise<Params> }) {
  const fuente = await fuentePrivada();
  if (!fuente) notFound();
  const params = await searchParams;
  return <main className="min-h-dvh bg-canvas pb-12 pt-[env(safe-area-inset-top)] text-ink has-[[data-lector-local]]:[&>header]:hidden has-[[data-lector-local]]:[&>div]:px-0">
    <header className="mb-6 flex min-h-14 items-center justify-between gap-2 border-b border-line px-3 text-sm">
      <a href={params.obra ? "/lectura-privada" : "/explorar"} className="text-accent-ink">← {params.obra ? "Catálogo" : "Volver"}</a>
      <h1 className="truncate font-bold">{fuente.nombre} · +18</h1>
      <a href={fuente.url} target="_blank" rel="noopener noreferrer" className="text-accent-ink">Sitio ↗</a>
    </header>
    <div className="mx-auto max-w-6xl px-4">
      {params.obra ? <Ficha base={fuente.url} id={params.obra} continuar={params.continuar === "1"} /> : <Catalogo base={fuente.url} params={params} />}
    </div>
  </main>;
}
