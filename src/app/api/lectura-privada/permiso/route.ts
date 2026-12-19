import { fuentePrivada } from "@/lib/fuentePrivada";
import { androidVariantFromUserAgent } from "@/lib/androidVariant";
import { getSessionUser } from "@/lib/auth";

// La presencia del plugin en el APK público no concede acceso a la fuente.
export async function GET(req: Request) {
  const permitido = androidVariantFromUserAgent(req.headers.get("user-agent") ?? "") === "local"
    && await fuentePrivada() && String((await getSessionUser())?.id) === req.headers.get("X-Cuenta");
  return new Response(null, {
    status: permitido ? 204 : 404,
    headers: { "Cache-Control": "private, no-store" },
  });
}
