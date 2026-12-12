"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useExperience } from "@/components/experience/ExperienceShell";
import {
  leerEstadoFuente,
  leerUltimaFuente,
  leerUltimoExplorar,
} from "@/lib/navegacionEstado";

/**
 * Barra de navegación inferior para teléfonos. En pantallas altas (S26
 * Ultra y similares) los enlaces de arriba quedan lejos del pulgar, así que
 * en móvil la navegación principal vive abajo, como en cualquier app.
 * Respeta la barra de gestos del sistema con safe-area.
 */

const LECTURA_ITEMS = [
  {
    href: "/lectura",
    label: "Inicio",
    exact: true,
    icon: "M3 10.5 12 3l9 7.5V21h-6.5v-7h-5v7H3Z",
  },
  {
    href: "/lectura/descubrir",
    label: "Descubrir",
    icon: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM16 8l-2.3 5.7L8 16l2.3-5.7Z",
  },
  {
    href: "/biblioteca?f=normal",
    label: "Biblioteca",
    icon: "M5 3h14v18l-7-4.5L5 21Z",
  },
  {
    href: "/explorar",
    label: "Catálogo",
    icon: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  },
  {
    href: "/mas",
    label: "Más",
    icon: "M4 6h16M4 12h16M4 18h16",
  },
];

const ANIME_ITEMS = [
  {
    href: "/explorar?seccion=animada",
    label: "Descubrir",
    exact: true,
    icon: "M3 10.5 12 3l9 7.5V21h-6.5v-7h-5v7H3Z",
  },
  {
    href: "/explorar?seccion=animada&vista=catalogo",
    label: "Catálogo",
    icon: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  },
  {
    href: "/explorar?seccion=animada&vista=milista",
    label: "Mi lista",
    icon: "M5 3h14v18l-7-4.5L5 21Z",
  },
  {
    href: "/explorar?seccion=animada&vista=catalogo&status=emision",
    label: "En emisión",
    icon: "M9 7 16 12 9 17ZM5 4a12 12 0 0 0 0 16M19 4a12 12 0 0 1 0 16",
  },
  {
    href: "/mas",
    label: "Más",
    icon: "M4 6h16M4 12h16M4 18h16",
  },
];

const ANIME_SOURCES = new Set(["jkanime", "tioanime", "mundodonghua", "hentaitv"]);

function fuenteAnimeDePathname(pathname: string): string | null {
  const m = /^\/(?:explorar|anime)\/(jkanime|tioanime|mundodonghua|hentaitv)(?:\/|$)/.exec(pathname);
  return m ? m[1] : null;
}

export function MobileNav() {
  const pathname = usePathname();
  const params = useSearchParams();
  const { mode } = useExperience();
  const [ultimoLectura, setUltimoLectura] = useState<string | null>(null);
  const [ultimaFuenteAnimeGuardada, setUltimaFuenteAnimeGuardada] = useState<string | null>(null);
  const [ultimoCatalogoAnime, setUltimoCatalogoAnime] = useState<string | null>(null);

  const isAnime = mode === "anime";
  const paramAnimeSource = params.get("anime_fuente");
  const pathAnimeSource = fuenteAnimeDePathname(pathname);
  const animeSource =
    (paramAnimeSource && ANIME_SOURCES.has(paramAnimeSource) ? paramAnimeSource : null) ??
    pathAnimeSource ??
    ultimaFuenteAnimeGuardada ??
    "jkanime";

  useEffect(() => {
    setUltimoLectura(leerUltimoExplorar("lectura"));
    const fAnime =
      (paramAnimeSource && ANIME_SOURCES.has(paramAnimeSource) ? paramAnimeSource : null) ??
      pathAnimeSource ??
      leerUltimaFuente("anime") ??
      "jkanime";
    setUltimaFuenteAnimeGuardada(fAnime);

    const estado = leerEstadoFuente("anime", fAnime) ?? leerUltimoExplorar("anime");
    if (estado && estado.startsWith("/explorar")) {
      try {
        const u = new URL(estado, "http://localhost");
        const ef = u.searchParams.get("anime_fuente") || "jkanime";
        const vista = u.searchParams.get("vista");
        if (ef === fAnime && (fAnime === "hentaitv" ? vista !== "milista" && vista !== "historial" : vista === "catalogo")) {
          setUltimoCatalogoAnime(estado);
        } else {
          setUltimoCatalogoAnime(null);
        }
      } catch {
        setUltimoCatalogoAnime(null);
      }
    } else {
      setUltimoCatalogoAnime(null);
    }
  }, [pathname, params, paramAnimeSource, pathAnimeSource]);

  const statusEmision = animeSource === "tioanime" ? "1" : "emision";
  const items = isAnime
    ? ANIME_ITEMS.map((it) => {
        if (it.href === "/mas") return it;
        if (it.label === "Descubrir") {
          return {
            ...it,
            href: animeSource === "hentaitv"
              ? `/explorar?seccion=animada&anime_fuente=hentaitv`
              : `/explorar?seccion=animada&anime_fuente=${animeSource}`,
          };
        }
        if (it.label === "Catálogo") {
          return {
            ...it,
            href:
              ultimoCatalogoAnime ??
              (animeSource === "hentaitv"
                ? `/explorar?seccion=animada&anime_fuente=hentaitv`
                : `/explorar?seccion=animada&anime_fuente=${animeSource}&vista=catalogo`),
          };
        }
        if (it.label === "Mi lista") {
          return {
            ...it,
            href: `/explorar?seccion=animada&anime_fuente=${animeSource}&vista=milista`,
          };
        }
        if (it.label === "En emisión") {
          if (animeSource === "hentaitv") {
            return {
              ...it,
              label: "Recientes",
              href: `/explorar?seccion=animada&anime_fuente=hentaitv&sort=modified_desc`,
            };
          }
          return {
            ...it,
            href: `/explorar?seccion=animada&anime_fuente=${animeSource}&vista=catalogo&status=${statusEmision}`,
          };
        }
        return it;
      })
    : LECTURA_ITEMS.map((it) =>
        it.href === "/explorar" && ultimoLectura ? { ...it, href: ultimoLectura } : it
      );

  const currentVista = params.get("vista") || null;
  const currentSeccion = params.get("seccion") || null;
  const currentStatus = params.get("status") || null;
  const currentSort = params.get("sort") || null;

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-panel md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      aria-label="Navegación principal"
      data-od-id="mobile-nav"
    >
      <ul className="mx-auto flex max-w-md items-stretch justify-around">
        {items.map((item) => {
          const itemUrl = new URL(item.href, "http://localhost");
          const itemPath = itemUrl.pathname;
          const itemVista = itemUrl.searchParams.get("vista") || null;
          const itemStatus = itemUrl.searchParams.get("status") || null;
          const itemSort = itemUrl.searchParams.get("sort") || null;

          let active = false;
          if (item.href === "/mas") {
            active = pathname === "/mas" || pathname === "/perfil" || pathname === "/ajustes" || pathname === "/noticias" || pathname === "/aleatorio";
          } else if (isAnime) {
            if (itemStatus) {
              active = pathname === "/explorar" && currentSeccion === "animada" && currentStatus === itemStatus;
            } else if (item.label === "Recientes" && itemSort) {
              active = pathname === "/explorar" && currentSeccion === "animada" && currentSort === itemSort;
            } else if (item.label === "Mi lista") {
              active = pathname === "/explorar" && currentSeccion === "animada" && (currentVista === "milista" || currentVista === "historial");
            } else if (item.label === "Catálogo") {
              active = pathname === "/explorar" && currentSeccion === "animada" && !currentStatus && (
                animeSource === "hentaitv"
                  ? !currentVista && !currentSort
                  : currentVista === "catalogo"
              );
            } else if (item.exact) {
              active = pathname === "/explorar" && currentSeccion === "animada" && !currentVista && !currentStatus && animeSource !== "hentaitv";
            }
          } else {
            if (item.exact) {
              active = pathname === "/lectura" || pathname === "/";
            } else if (itemPath === "/biblioteca") {
              active = pathname === "/biblioteca" || pathname === "/fuentes";
            } else if (itemPath === "/lectura/descubrir") {
              active = pathname === "/lectura/descubrir";
            } else if (itemPath === "/explorar") {
              active = pathname === "/explorar" && currentSeccion !== "animada";
            } else {
              active = pathname === itemPath;
            }
          }

          return (
            <li key={item.label} className="flex-1">
              <Link
                href={item.href}
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[3.6rem] flex-col items-center justify-center gap-1 transition-colors ${
                  active ? "text-[var(--accent-fg)] font-bold" : "text-[#8a92a6] hover:text-[#e0e4ef]"
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" stroke="currentColor" strokeWidth={active ? 2 : 1.7} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={item.icon} />
                </svg>
                <span className="text-[10.5px] tracking-tight">
                  {item.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
