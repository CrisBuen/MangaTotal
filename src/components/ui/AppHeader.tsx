"use client";

import Image from "next/image";
import Link from "next/link";
import { buttonStyles } from "./Button";
import { HeaderNavLink } from "./HeaderNavLink";
import { LogoutButton } from "./LogoutButton";
import { UserAvatar } from "./UserAvatar";
import { useExperience } from "@/components/experience/ExperienceShell";

interface HeaderUser {
  nickname: string;
  avatarPath: string | null;
  isAdmin: boolean;
  animeEnabled?: boolean;
}

const adminLinks = [
  { href: "/admin", label: "Resumen", exact: true },
  { href: "/admin/analiticas", label: "Analíticas" },
  { href: "/admin/subir", label: "Subir capítulo" },
  { href: "/admin/series", label: "Series" },
  { href: "/admin/noticias", label: "Noticias" },
  { href: "/admin/usuarios", label: "Usuarios" },
];

export function AppHeader({
  user,
  mode = "reader",
}: {
  user: HeaderUser | null;
  mode?: "reader" | "admin";
}) {
  const experience = useExperience();
  const watching = mode !== "admin" && experience.mode === "anime";

  return (
    <header
      className="sticky top-0 z-40 border-b border-line bg-panel"
      data-od-id={mode === "admin" ? "admin-header" : "site-header"}
    >
      <div className="mx-auto flex min-h-12 max-w-app items-center gap-x-2 px-3 sm:min-h-16 sm:gap-x-3 sm:px-6 lg:gap-x-5 lg:px-10"
        style={{ paddingTop: "max(4px, env(safe-area-inset-top, 0px))" }}>
        <Link
          href={mode === "admin" ? "/admin" : watching ? "/explorar?seccion=animada" : "/lectura"}
          className="group flex min-h-9 shrink-0 items-center gap-1.5 pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink sm:min-h-11 sm:gap-2"
          data-od-id="brand-link"
          aria-label={mode === "admin" ? "MangaTotal, administración" : "MangaTotal, biblioteca"}
        >
          <Image
            src="/icons/mangatotal-logo-transparent.png"
            alt=""
            width={34}
            height={34}
            priority
            unoptimized
            className="h-6 w-6 shrink-0 object-contain sm:h-[34px] sm:w-[34px]"
          />
          <span className="leading-none">
            <span className="block font-display text-[15px] font-bold tracking-[-0.025em] text-ink sm:text-lg lg:text-xl">
              MangaTotal
            </span>
            {mode === "admin" && (
              <span className="mt-0.5 hidden font-mono text-[11px] font-medium tracking-[0.08em] text-faint sm:block">
                Administración
              </span>
            )}
          </span>
        </Link>

        {mode === "admin" && <nav
          className="flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap"
          data-od-id="admin-navigation"
          aria-label="Navegación de administración"
        >
          {adminLinks.map((link) => (
            <HeaderNavLink
              key={link.href}
              href={link.href}
              exact={link.exact}
            >
              {link.label}
            </HeaderNavLink>
          ))}
        </nav>}

        <div className="ml-auto flex min-h-9 sm:min-h-11 items-center gap-1 sm:gap-1.5" data-od-id="account-actions">
          {mode !== "admin" && experience.animeEnabled && (
            <Link href="/?elegir=1" className="od-switch-world" aria-label="Cambiar entre lectura y anime">
              <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 7h17l-4-4M21 17H4l4 4" />
              </svg>
              <span>Cambiar sección</span>
            </Link>
          )}
          {mode !== "admin" && (
            <Link
              href="/mas"
              className={buttonStyles({
                variant: "secondary",
                size: "sm",
                className: "hidden md:inline-flex",
              })}
              data-od-id="more-link"
            >
              Más
            </Link>
          )}
          {mode === "admin" && (
            <Link href="/" className={buttonStyles({ variant: "ghost", size: "sm" })}>
              <span className="sm:hidden">Sitio</span>
              <span className="hidden sm:inline">Ver MangaTotal</span>
            </Link>
          )}

          {user ? (
            <>
              {mode !== "admin" && (
                <Link
                  href="/perfil"
                  className="hidden md:flex min-h-11 items-center gap-2 rounded-md px-1 text-sm text-subtle transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink"
                  aria-label={`Abrir perfil de ${user.nickname}`}
                >
                  <span className="hidden max-w-28 truncate xl:block">{user.nickname}</span>
                  <UserAvatar
                    nickname={user.nickname}
                    avatarPath={user.avatarPath}
                    className="h-8 w-8 rounded-full border border-line-strong bg-raised"
                    fallbackClassName="font-display text-lg font-semibold text-ink"
                  />
                </Link>
              )}
              {mode !== "admin" && user.isAdmin && (
                <Link
                  href="/admin"
                  prefetch={false}
                  className={buttonStyles({
                    variant: "secondary",
                    size: "sm",
                    className:
                      "border-accent/50 bg-[var(--accent-soft)] text-accent-ink hover:border-accent hover:bg-accent hover:text-white",
                  })}
                  data-od-id="admin-panel-link"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3.5 w-3.5 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="3" width="7" height="9" rx="1" />
                    <rect x="14" y="3" width="7" height="5" rx="1" />
                    <rect x="14" y="12" width="7" height="9" rx="1" />
                    <rect x="3" y="16" width="7" height="5" rx="1" />
                  </svg>
                  <span>Panel</span>
                </Link>
              )}
              {mode === "admin" && (
                <span className="hidden max-w-28 truncate px-2 text-sm text-subtle lg:block">
                  {user.nickname}
                </span>
              )}
              <div className="hidden md:inline-flex">
                <LogoutButton />
              </div>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={buttonStyles({ variant: "ghost", size: "sm" })}
                data-od-id="login-link"
              >
                Entrar
              </Link>
              <Link
                href="/registro"
                className={buttonStyles({ variant: "primary", size: "sm", className: "hidden sm:inline-flex" })}
                data-od-id="register-link"
              >
                Registrarse
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
