import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { esFuenteExterna, fichaHref } from "@/lib/externas";
import { resolverIdBiblioteca } from "@/lib/resolverBiblioteca";
import type { Equivalencia } from "@/lib/migracionCapitulos";

export const dynamic = "force-dynamic";

interface Referencia { source: string; externalId: string }
interface Solicitud {
  origen: Referencia;
  destino: Referencia & { title: string; slug?: string; coverUrl?: string; type?: string };
  equivalencias: Equivalencia[];
  local?: { ultimo: string | null; pagina: number; paginas: [string, number][]; cota: number | null } | null;
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  const body: Solicitud | null = await req.json().catch(() => null);
  if (!body || !esFuenteExterna(body.origen?.source) || !body.origen.externalId ||
      !esFuenteExterna(body.destino?.source) || !body.destino.externalId || !body.destino.title ||
      !Array.isArray(body.equivalencias) || body.equivalencias.some(e =>
        !e || typeof e.origen !== "string" || typeof e.destino !== "string" || typeof e.nombre !== "string" || !e.destino)) {
    return NextResponse.json({ error: "Datos de migración inválidos" }, { status: 400 });
  }
  const { origen, destino, local } = body;
  const paginaValida = (n: number) => Number.isSafeInteger(n) && n >= 1 && n <= 2_147_483_647;
  if (local && (!paginaValida(local.pagina) || !Array.isArray(local.paginas) ||
    local.paginas.some(par => !Array.isArray(par) || typeof par[0] !== "string" || !paginaValida(par[1])) ||
    (local.cota != null && !Number.isFinite(local.cota)))) {
    return NextResponse.json({ error: "Progreso local inválido." }, { status: 400 });
  }
  const mapa = new Map(body.equivalencias.map(e => [e.origen, e]));
  const [origenId, destinoId] = await Promise.all([
    resolverIdBiblioteca(user.id, origen.source, origen.externalId),
    resolverIdBiblioteca(user.id, destino.source, destino.externalId, destino.type),
  ]);
  if (origen.source === destino.source && origenId === destinoId) {
    return NextResponse.json({ error: "Elegí una obra distinta." }, { status: 400 });
  }
  const where = (source: string, externalId: string) => ({ userId_source_externalId: { userId: user.id, source, externalId } });
  try {
    // La eliminación en cascada solo ocurre cuando todos los marcadores tienen destino.
    const error = await db.$transaction(async tx => {
      const original = await tx.externalSeries.findUnique({ where: where(origen.source, origenId), include: { chapterProgress: true } });
      const previa = await tx.externalSeries.findUnique({ where: where(destino.source, destinoId), include: { chapterProgress: true } });
      if (!original && previa && !local) return null; // Reintento después de una respuesta perdida.
      const ultimoId = original?.lastChapterId ?? local?.ultimo;
      const ultimo = mapa.get(ultimoId ?? "");
      if ((ultimoId && !ultimo) || original?.chapterProgress.some(c => !mapa.has(c.chapterId)) || local?.paginas.some(([id]) => !mapa.has(id))) {
        return "Hay capítulos leídos sin equivalente en el destino. Se conservó la obra de origen.";
      }
      const legado = original && !original.chapterProgress.length && original.lastChapterName?.trim()
        ? Number(original.lastChapterName) : NaN;
      const cota = Math.max(original?.readThroughNumber ?? (Number.isFinite(legado) ? legado : !original ? local?.cota ?? -Infinity : -Infinity), previa?.readThroughNumber ?? -Infinity);
      const existentes = new Map(previa?.chapterProgress.map(c => [c.chapterId, c.pageNumber]));
      const paginaActual = Math.max(original?.lastPageNumber ?? local?.pagina ?? 1, existentes.get(ultimo?.destino ?? "") ?? 1);
      const datos = {
        title: destino.title, slug: destino.slug, coverUrl: destino.coverUrl, type: destino.type,
        saved: (original?.saved ?? true) || previa?.saved === true,
        readThroughNumber: Number.isFinite(cota) ? cota : null,
        ...(ultimo && { lastChapterId: ultimo.destino, lastChapterName: ultimo.nombre, lastPageNumber: paginaActual }),
      };
      const nueva = await tx.externalSeries.upsert({
        where: where(destino.source, destinoId),
        create: { ...datos, userId: user.id, source: destino.source, externalId: destinoId },
        update: datos,
      });
      const paginas = new Map<string, number>();
      for (const [id, page] of local?.paginas ?? []) {
        const cap = mapa.get(id)!.destino;
        paginas.set(cap, Math.max(paginas.get(cap) ?? 1, page));
      }
      for (const c of original?.chapterProgress ?? []) {
        const id = mapa.get(c.chapterId)!.destino;
        paginas.set(id, Math.max(c.pageNumber, paginas.get(id) ?? 1));
      }
      if (ultimo) paginas.set(ultimo.destino, Math.max(paginas.get(ultimo.destino) ?? 1, paginaActual));
      const nuevas = [];
      const actualizar = new Map<number, string[]>();
      for (const [chapterId, pageNumber] of paginas) {
        const previaPagina = existentes.get(chapterId);
        if (previaPagina === undefined) nuevas.push({ externalSeriesId: nueva.id, chapterId, pageNumber });
        else if (pageNumber > previaPagina) {
          const ids = actualizar.get(pageNumber) ?? [];
          ids.push(chapterId);
          actualizar.set(pageNumber, ids);
        }
      }
      for (const [pageNumber, ids] of actualizar) {
        await tx.externalChapterProgress.updateMany({
          where: { externalSeriesId: nueva.id, chapterId: { in: ids } }, data: { pageNumber },
        });
      }
      if (nuevas.length) await tx.externalChapterProgress.createMany({ data: nuevas });
      if (original) await tx.externalSeries.delete({ where: { id: original.id } });
      return null;
    }, { isolationLevel: "Serializable", timeout: 15000 });
    if (error) return NextResponse.json({ error }, { status: 409 });
    return NextResponse.json({ ok: true, usuario: user.id, origenId, destinoId, href: fichaHref(destino.source, destino.externalId, destino.slug ?? null) });
  } catch {
    return NextResponse.json({ error: "No se pudo completar la migración. Podés reintentar." }, { status: 503 });
  }
}
