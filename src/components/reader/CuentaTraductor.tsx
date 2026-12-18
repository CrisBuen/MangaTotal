"use client";

import { createContext, useContext, type ReactNode } from "react";
import dynamic from "next/dynamic";

const Cuenta = createContext<number | null>(null);
const Panel = dynamic(() => import("./TraductorLocal"), { ssr: false });

export function CuentaTraductor({ id, children }: { id: number; children: ReactNode }) {
  return <Cuenta.Provider value={id}>{children}</Cuenta.Provider>;
}

export function AjustesTraduccion() {
  const cuenta = useContext(Cuenta);
  return cuenta ? <Panel key={cuenta} cuenta={cuenta} /> : null;
}
