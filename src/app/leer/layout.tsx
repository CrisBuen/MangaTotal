import { headers } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { androidVariantFromUserAgent } from "@/lib/androidVariant";
import { CuentaTraductor } from "@/components/reader/CuentaTraductor";

export default async function Lectura({ children }: { children: React.ReactNode }) {
  const agente = (await headers()).get("user-agent") ?? "";
  if (androidVariantFromUserAgent(agente) !== "local") return children;
  const u = await getSessionUser();
  if (!u?.isAdmin || !u.emailVerifiedAt || u.nickname !== "Nycks") return children;
  return <CuentaTraductor id={u.id}>{children}</CuentaTraductor>;
}
