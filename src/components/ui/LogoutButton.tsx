"use client";

import { useRouter } from "next/navigation";
import { buttonStyles } from "./Button";
import { borrarCachePrivadaAndroid } from "@/lib/androidCache";
import { ajustarPortadas, cancelarPortadas } from "@/lib/cachePortadas";
import { isAndroidApp } from "@/lib/appVersion";
import { limpiarActualizacionesBiblioteca } from "@/components/library/ActualizacionesBiblioteca";

export function LogoutButton({ label = "Salir" }: { label?: string }) {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        limpiarActualizacionesBiblioteca();
        await fetch("/api/auth/logout", { method: "POST" });
        await borrarCachePrivadaAndroid();
        if (isAndroidApp()) {
          cancelarPortadas();
          await ajustarPortadas(undefined, true).catch(() => {});
        }
        router.push("/login");
        router.refresh();
      }}
      className={buttonStyles({ variant: "ghost", size: "sm" })}
      data-od-id="logout-button"
    >
      {label}
    </button>
  );
}
