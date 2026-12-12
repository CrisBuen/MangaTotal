"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { LogoutButton } from "@/components/ui/LogoutButton";
import { useExperience } from "./ExperienceShell";
import { leerUltimaRutaMundo, marcarSiguienteComoReemplazo } from "@/lib/navegacionEstado";

/** Una cuenta existente, no perfiles nuevos ni otra identidad de biblioteca. */
export function ExperienceEntry() {
  const { user, animeEnabled } = useExperience();
  const params = useSearchParams();
  const [selected, setSelected] = useState(!user || params.get("elegir") === "1");
  const [entering, setEntering] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  useEffect(() => {
    const limpiar = () => setEntering(false);
    window.addEventListener("pageshow", limpiar);
    return () => {
      window.removeEventListener("pageshow", limpiar);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const select = () => {
    setEntering(true);
    timer.current = setTimeout(() => { setSelected(true); setEntering(false); requestAnimationFrame(() => title.current?.focus()); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240);
  };
  const enter = (mundo: "lectura" | "anime", fallback: string) => {
    if (entering) return;
    setEntering(true);
    const destino = leerUltimaRutaMundo(mundo) || fallback;
    if (params.get("elegir") === "1") {
      marcarSiguienteComoReemplazo();
      router.replace(destino);
    } else {
      router.push(destino);
    }
  };
  return <div className="od-entry" data-entering={entering}>
    <Link href="/" className="od-entry-brand" aria-label="MangaTotal, entrada"><Image src="/icons/mangatotal-logo-transparent.png" alt="" width={38} height={38} priority unoptimized /><span>MangaTotal</span></Link>
    <section className="od-entry-panel" aria-busy={entering}>
      {!selected && user ? <>
        <p className="od-eyebrow">Tu próxima historia te espera</p>
        <h1>¿Continuamos?</h1>
        <button className="od-profile-choice" onClick={select} disabled={entering} aria-label={`Continuar como ${user.nickname}`}>
          <UserAvatar nickname={user.nickname} avatarPath={user.avatarPath} className="od-entry-avatar" fallbackClassName="text-5xl font-bold" />
          <span>{user.nickname}</span>
        </button>
        <LogoutButton label="Cerrar sesión" />
      </> : <>
        {user && <p className="od-eyebrow">Hola, {user.nickname}</p>}
        <h1 tabIndex={-1} ref={title}>{animeEnabled ? "¿Qué te apetece hoy?" : "¿Qué querés leer hoy?"}</h1>
        <div className="od-worlds">
          <button className="od-world reading" onClick={() => enter("lectura", "/lectura")} disabled={entering}>
            <span className="od-world-art" aria-hidden="true">
              <Image
                src="/branding/welcome-lectura.jpg"
                alt=""
                width={480}
                height={320}
                sizes="(max-width: 600px) 94vw, 480px"
                priority
                className="od-world-img"
              />
            </span>
            <WorldLabel title="Lectura" detail="Manga, manhwa y manhua" />
          </button>
          {animeEnabled && (
            <button
              className="od-world watching"
              onClick={() => enter("anime", "/explorar?seccion=animada")}
              disabled={entering}
            >
              <span className="od-world-art" aria-hidden="true">
                <Image
                  src="/branding/welcome-anime.jpg"
                  alt=""
                  width={480}
                  height={320}
                  sizes="(max-width: 600px) 94vw, 480px"
                  priority
                  className="od-world-img"
                />
              </span>
              <WorldLabel title="Anime" detail="Series, películas y donghua" />
            </button>
          )}
        </div>
        {!user ? <p className="od-entry-note"><Link href="/login">Iniciá sesión</Link> o <Link href="/registro">creá una cuenta</Link> para guardar tu progreso.</p> : <div className="od-entry-account"><button onClick={() => setSelected(false)}>← Volver a mi cuenta</button><LogoutButton label="Cerrar sesión" /></div>}
      </>}
      {entering && <p className="od-entry-loading" role="status">Preparando tu experiencia…</p>}
    </section>
    <nav className="od-entry-links" aria-label="Información"><Link href="/mas">Más sobre MangaTotal</Link><Link href="/privacidad">Privacidad</Link></nav>
  </div>;
}

function WorldLabel({ title, detail }: { title: string; detail: string }) {
  return <span className="od-world-label">
    <span><strong>{title}</strong><span>{detail}</span></span>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12h16m-7-7 7 7-7 7" />
    </svg>
  </span>;
}
