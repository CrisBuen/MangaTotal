// Pruebas aisladas sin red, servidor, cuenta ni caché del dispositivo.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function entorno() {
  const navigator = { userAgent: "Android MangaTotalChannel/local", onLine: true, connection: { type: "wifi" } };
  const document = { hidden: false };
  const imagenes = [], timers = [], datos = new Map(), modulos = new Map();
  const location = { origin: "https://www.mangatotal.com" };
  const localStorage = { getItem: k => datos.get(k), setItem: (k, v) => datos.set(k, v) };
  function cargar(archivo) {
    if (archivo === "react") return {};
    const nombre = archivo.replace(/^(@\/lib\/|\.\/)/, "");
    if (modulos.has(nombre)) return modulos.get(nombre);
    const ruta = nombre === "usePrecargaMovil" ? "components/reader/" : "lib/";
    const codigo = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../src", ruta, nombre + ".ts"), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const exports = {};
    vm.runInNewContext(codigo, { exports, require: cargar, navigator, document, location, window: { location },
      localStorage, URL, AbortController, setTimeout: fn => timers.push(fn),
      Image: class { set src(v) { imagenes.push(v); } removeAttribute() { imagenes.pop(); } },
    });
    modulos.set(nombre, exports);
    return exports;
  }
  return { navigator, document, imagenes, timers, cargar };
}

test("En ambas ediciones se adapta al ritmo, la conexión y la visibilidad", () => {
  const e = entorno();
  const { paginasPorDelante } = e.cargar("rendimientoAndroid");
  const medir = () => [paginasPorDelante(false), paginasPorDelante(true)];
  for (const canal of ["play", "local"]) {
    e.navigator.userAgent = "Android MangaTotalChannel/" + canal;
    e.navigator.connection = { type: "wifi" };
    assert.deepEqual(medir(), [5, 8]);
    e.navigator.connection = { type: "cellular" };
    assert.deepEqual(medir(), [2, 4]);
    for (const ajuste of [{ saveData: true }, { effectiveType: "3g" }, { downlink: 0.7 }]) {
      e.navigator.connection = ajuste;
      assert.deepEqual(medir(), [0, 0]);
    }
    e.navigator.connection = {};
    e.document.hidden = true;
    assert.deepEqual(medir(), [0, 0]);
    e.document.hidden = false;
    e.navigator.onLine = false;
    assert.deepEqual(medir(), [0, 0]);
    e.navigator.onLine = true;
  }
  e.navigator.userAgent = "Chrome";
  assert.deepEqual(medir(), [0, 0]);
});

test("La precarga no solicita recursos internos, proxies, R2, Vercel ni otros dominios", () => {
  const e = entorno();
  const { anticiparImagen } = e.cargar("usePrecargaMovil");
  const { clavePortada } = e.cargar("cachePortadas");
  const control = new AbortController();
  for (const url of ["/api/externo/catharsis?accion=imagen", "/api/images/portada.jpg",
    "https://www.mangatotal.com/a.webp", "https://test.vercel.app/b.webp", "https://abc.r2.dev/c.webp",
    "https://img.imolbl1.site.ejemplo.org/prueba.jpg", "https://ejemplo.org/imagen.png"]) {
    anticiparImagen(url, control.signal);
    assert.equal(clavePortada(url), null);
  }
  assert.equal(e.imagenes.length, 0);
  const url = "https://img.imolbl1.site/comics/1039/74448/1.webp";
  anticiparImagen(url, control.signal);
  assert.deepEqual(e.imagenes, [url]);
  control.abort();
  assert.equal(e.imagenes.length, 0);
  for (const host of ["tioanime.com", "www.mundodonghua.com", "cdn.jkdesa.com", "img2.1ikvisim.site", "img.imolbl1.site"]) {
    const imagen = "https://" + host + "/portada.jpg";
    assert.equal(clavePortada(imagen), imagen);
  }
});

test("El límite es configurable y preparar el siguiente capítulo requiere activación", () => {
  const { ajustesMovil, guardarAjustesMovil } = entorno().cargar("rendimientoAndroid");
  assert.equal(ajustesMovil().limite, 250);
  assert.equal(ajustesMovil().siguiente, false);
  for (const limite of [500, 0, 250]) {
    guardarAjustesMovil({ limite, siguiente: true });
    assert.equal(ajustesMovil().limite, limite);
    assert.equal(ajustesMovil().siguiente, true);
  }
});

test("Un capítulo preparado se comparte una vez, caduca y nunca impide el reintento normal", async () => {
  const e = entorno();
  const { prepararCapitulo, abrirCapitulo } = e.cargar("capituloMovil");
  let pedidos = 0;
  const cargar = async () => ++pedidos;
  await prepararCapitulo("lc:1", cargar);
  assert.equal(await prepararCapitulo("lc:1", cargar), 1);
  assert.equal(await abrirCapitulo("lc:1", cargar), 1);
  assert.equal(await abrirCapitulo("lc:1", cargar), 2);
  await prepararCapitulo("lc:2", cargar);
  e.timers.forEach(fn => fn());
  assert.equal(await abrirCapitulo("lc:2", cargar), 4);
  const fallo = prepararCapitulo("lc:3", async () => { throw Error("Sin conexión"); });
  assert.equal(await abrirCapitulo("lc:3", cargar), 5);
  await assert.rejects(fallo);
});
