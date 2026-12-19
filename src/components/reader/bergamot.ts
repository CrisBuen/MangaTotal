// @browsermt/bergamot-translator 0.4.9 (MPL-2.0). Los tres archivos del
// motor provienen del APK. Leerlos desde la página permite usar el puente
// de archivos de Capacitor incluso si el Worker no puede acceder al puente.
const firmas: Record<string, string> = {
  "translator-worker.js": "90257af9ee0758983501bdce77ca7ec168cd7360d4689298c20a81b0251d6b62",
  "bergamot-translator-worker.js": "748b2418418a2ffc6e70721aeb10098d8e6fb589ea156b91f4ae8bc3490d8f7a",
  "bergamot-translator-worker.wasm": "95a2b58dd6773bf1b3f345d71f9149928b9f75f4ec9c9064c0b3e42c298671b2",
};

export async function iniciarBergamot(directorio: string, signal: AbortSignal) {
  const cap = (window as Window & { Capacitor?: { convertFileSrc?: (p: string) => string } }).Capacitor;
  async function leer(nombre: string) {
    const url = cap?.convertFileSrc?.(directorio + "/" + nombre);
    if (!url || !new URL(url, location.origin).pathname.startsWith("/_capacitor_file_/")) throw Error("Falta el puente de archivos");
    const r = await fetch(url, { signal, cache: "no-store" });
    if (!r.ok) throw Error("Archivo local no disponible");
    const datos = await r.arrayBuffer();
    if (firmas[nombre]) {
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", datos));
      if (Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") !== firmas[nombre]) throw Error("Motor incompatible");
    }
    return datos;
  }
  const [codigo, glue, wasm] = await Promise.all(Object.keys(firmas).map(leer));
  signal.throwIfAborted();
  // Un solo Worker verificado evita habilitar importScripts desde blobs en la página.
  const fuente = new TextDecoder().decode(codigo)
    .replace("await self.fetch(new URL('./bergamot-translator-worker.wasm', self.location))",
      'new Response(this.options.wasm, {headers:{"Content-Type":"application/wasm"}})')
    .replace("self.importScripts('bergamot-translator-worker.js')", "cargarMotor(Module)")
    + "\nfunction cargarMotor(Module){\n" + new TextDecoder().decode(glue) + "\n}\n";
  const url = URL.createObjectURL(new Blob([fuente], { type: "text/javascript" }));
  let worker: Worker | undefined;
  let secuencia = 0;
  function cerrar() {
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
  signal.addEventListener("abort", cerrar, { once: true });
  // El lector ya procesa las franjas en serie. Transferir los pesos evita
  // mantener una segunda copia en el hilo que dibuja las páginas.
  function llamar<T>(name: string, args: unknown[], transfer: ArrayBuffer[] = []) {
    return new Promise<T>((ok, fallo) => {
      signal.throwIfAborted();
      const hilo = worker!;
      const id = ++secuencia;
      const abortar = () => { limpiar(); fallo(Error("Traducción interrumpida")); };
      const timer = setTimeout(abortar, 30000);
      function limpiar() {
        clearTimeout(timer);
        signal.removeEventListener("abort", abortar);
        hilo.onmessage = hilo.onerror = null;
      }
      signal.addEventListener("abort", abortar, { once: true });
      hilo.onerror = abortar;
      hilo.onmessage = ({ data }) => {
        if (data.id !== id) return;
        limpiar();
        if (data.error) fallo(Error(data.error.message));
        else ok(data.result);
      };
      hilo.postMessage({ id, name, args }, transfer);
    });
  }
  const par = { from: "en", to: "es" };
  try {
    worker = new Worker(url);
    await llamar("initialize", [{ wasm, cacheSize: 0 }], [wasm]);
    const [model, shortlist, vocab] = await Promise.all(["model.bin", "lex.bin", "vocab.bin"].map(leer));
    await llamar("loadTranslationModel", [par, { model, shortlist, vocabs: [vocab] }], [model, shortlist, vocab]);
    return async (frases: string[]) => {
      const texts = frases.map(text => ({ text, html: false, qualityScores: false }));
      const salida = await llamar<{target:{text:string}}[]>("translate", [{ models: [par], texts }]);
      if (salida.length !== frases.length || salida.some(s => !s.target.text.trim())) throw Error("Respuesta incompleta");
      return salida.map(s => s.target.text.trim());
    };
  } catch (e) {
    cerrar();
    throw e;
  }
}
