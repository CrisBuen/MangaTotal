export const OLYMPUS_WEB = "https://olympusxyz.com";
export const HOST_PORTADAS_OLYMPUS = "img.imolbl1.site";

/** El catálogo cambió de dominio, pero conservó las rutas de portadas de cómics y novelas. */
export function portadaOlympusVigente(src: string): string {
  // /img pertenece al sitio de Olympus. También llega así desde la caché
  // de Explorar y desde fichas guardadas antes de corregir el adaptador.
  if (/^\/img\/\d+\/[\w-]+\.(?:webp|avif|png|jpe?g)(?:\?[^#]*)?$/i.test(src)) {
    return OLYMPUS_WEB + src;
  }
  return src.replace(/^https:\/\/media\.imagesolymp\.xyz\/(?=(?:comics|novels)\/covers\/)/i, `https://${HOST_PORTADAS_OLYMPUS}/`);
}
