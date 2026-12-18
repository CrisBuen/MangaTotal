import { headers } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { androidVariantFromUserAgent } from "@/lib/androidVariant";
import { CuentaTraductor } from "@/components/reader/CuentaTraductor";

export default async function Lectura({ children }: { children: React.ReactNode }) {
  const agente = (await headers()).get("user-agent") ?? "";
  if (!androidVariantFromUserAgent(agente)) return children;
  const u = await getSessionUser();
  if (!u) return children;
  return <CuentaTraductor id={u.id}>{children}</CuentaTraductor>;
}
