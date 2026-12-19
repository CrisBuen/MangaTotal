// Solo contenido que el lector oficial ya entregó tras su verificación.
// No leer cookies, tokens ni datos de otras secciones de la página.
(function pagina(ruta, indice) {
  if (location.origin !== "https://mangas.codearctraducciones.com" || location.pathname !== ruta) return null;
  const zona = document.querySelector('[data-reader-media="true"]');
  if (!zona || !zona.querySelector("img,canvas")) return null;
  const total = Number(Array.from(document.scripts, s =>
    s.textContent.replace(/\\"/g, '"').match(/"totalPages"\s*:\s*"?(\d+)/)?.[1]).find(Boolean));
  if (!total || total > 400 || indice >= total) return { error: true };
  const elementos = [...zona.querySelectorAll("img,canvas")].filter(el => el.getBoundingClientRect().width > 60);
  if (elementos.length > total) return null;
  const el = elementos[indice];
  if (!el) {
    elementos[elementos.length - 1]?.scrollIntoView({ block: "end" });
    return null;
  }
  el.scrollIntoView({ block: "center" });
  const imagen = el.tagName === "IMG";
  const ancho = imagen ? el.naturalWidth : el.width;
  const alto = imagen ? el.naturalHeight : el.height;
  if (ancho < 100 || alto < 50 || (imagen && !el.complete)) return null;
  // Un canvas recién insertado todavía puede estar vacío.
  if (!imagen && !el.dataset.mtPreparado) {
    el.dataset.mtPreparado = "1";
    return null;
  }
  try {
    // Un blob de la ventana oficial no se puede abrir desde la otra WebView.
    // Transferir solo una página por vez y liberar el lienzo al terminar.
    // Reducir solo las tiras que exceden el presupuesto del lienzo temporal.
    const escala = Math.min(1, 16383 / Math.max(ancho, alto), Math.sqrt(18000000 / (ancho * alto)));
    const lienzo = imagen || escala < 1 ? document.createElement("canvas") : el;
    if (lienzo !== el) {
      lienzo.width = Math.max(1, Math.floor(ancho * escala));
      lienzo.height = Math.max(1, Math.floor(alto * escala));
      lienzo.getContext("2d").drawImage(el, 0, 0, lienzo.width, lienzo.height);
    }
    const datos = lienzo.toDataURL("image/webp", 0.96);
    if (lienzo !== el) lienzo.width = 0;
    if (datos.length > 12000000 || !datos.startsWith("data:image/")) return { error: true };
    return { total, ancho, alto, datos };
  } catch {
    // Si no permite leer píxeles, solo se admite la URL directa de su CDN.
    const url = imagen && el.currentSrc;
    if (url && /^https:\/\/(cdn|data)\.codearctraducciones\.com\/manga\//.test(url))
      return { total, ancho, alto, url };
    return { error: true };
  }
})
