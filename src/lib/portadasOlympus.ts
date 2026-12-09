export const HOST_PORTADAS_OLYMPUS = "img.imolbl1.site";

/** El catálogo cambió de dominio, pero conservó las rutas de portadas de cómics y novelas. */
export function portadaOlympusVigente(src: string): string {
  return src.replace(/^https:\/\/media\.imagesolymp\.xyz\/(?=(?:comics|novels)\/covers\/)/i, `https://${HOST_PORTADAS_OLYMPUS}/`);
}
