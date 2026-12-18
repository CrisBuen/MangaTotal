import { notFound } from "next/navigation";
import { fuentePrivada } from "@/lib/fuentePrivada";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function LecturaPrivada() {
  const fuente = await fuentePrivada();
  if (!fuente) notFound();

  return (
    <main className="flex h-dvh flex-col bg-canvas pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      <header className="flex min-h-14 items-center justify-between gap-2 border-b border-line px-3">
        <a href="/explorar" className="inline-flex min-h-11 items-center text-sm text-accent-ink">← Volver</a>
        <h1 className="truncate text-sm font-bold text-ink">{fuente.nombre} · +18</h1>
        <a href={fuente.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm text-accent-ink">Sitio ↗</a>
      </header>
      <iframe title={fuente.nombre} src={fuente.url} referrerPolicy="no-referrer"
        sandbox="allow-forms allow-scripts allow-same-origin" allowFullScreen
        className="min-h-0 w-full flex-1 border-0" />
    </main>
  );
}
