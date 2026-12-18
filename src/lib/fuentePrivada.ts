import { peticionDesdePlayStore } from "./contentAccess";
import { getSessionUser } from "./auth";

// El nickname es único en User. Validar los datos actuales de la cuenta
// en cada entrada, incluso cuando la cookie todavía indica que es admin.
export async function fuentePrivada() {
  const user = await getSessionUser();
  if (!user || user.nickname !== "Nycks" || !user.isAdmin || !user.emailVerifiedAt ||
      !user.showAdultContent || await peticionDesdePlayStore()) return null;
  return { nombre: "Code Arc Mangas", url: "https://mangas.codearctraducciones.com/" };
}
