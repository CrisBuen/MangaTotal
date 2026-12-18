const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");

function entorno(fetch, puente = {}, nativo = false) {
  const window = { location: { origin: "https://app.vercel.app" }, ...puente };
  const modulos = {
    jszip: require("jszip"),
    "./fuenteNativa": { fuenteNativaDisponible: () => nativo, traerJson: async url => (await fetch(url)).json() },
    "./olympus": { OLYMPUS_WEB: "https://olympusxyz.com" },
    "./androidCache": {}, "./referenciasLectura": {},
  };
  function cargar(nombre) {
    const codigo = fs.readFileSync("src/lib/" + nombre + ".ts", "utf8");
    const { outputText } = ts.transpileModule(codigo, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
    } });
    const exports = {};
    new Function("exports", "require", "window", "fetch", outputText)(exports, id => {
      assert.ok(id in modulos, id);
      return modulos[id];
    }, window, fetch);
    return exports;
  }
  modulos["@/lib/imagenFuenteNativa"] = cargar("imagenFuenteNativa");
  modulos["./portadasOlympus"] = cargar("portadasOlympus");
  modulos["./descargaDirecta"] = cargar("descargaDirecta");
  return { ...cargar("descargaCapitulo"), ...modulos["./descargaDirecta"], ...cargar("olympusCliente") };
}

const imagen = "https://img.imolbl1.site/comics/1/2/3.webp";
const bytes = Buffer.from("RIFF0000WEBP");
const proxy = url => "/api/externo/imagen?u=" + encodeURIComponent(url);

test("Un fallo persistente de escritura no produce un ZIP incompleto", async () => {
  const carpeta = {
    name: "MangaTotal",
    getDirectoryHandle: async () => carpeta,
    getFileHandle: async nombre => {
      if (nombre === "002.webp") throw new Error("Sin espacio");
      return { createWritable: async () => ({ write: async () => {}, close: async () => {} }) };
    },
  };
  const api = entorno(async () => new Response(bytes), { showDirectoryPicker: async () => carpeta });
  await api.prepararCarpetaDestinoPC();
  await assert.rejects(api.descargarCapituloLocal({
    fuente: "Olympus", serie: "Serie", capitulo: "1", obtenerPaginas: async () => [imagen, imagen],
  }), /Guardado incompleto/);
});

test("Web pide el original y rechaza destinos propios, anidados y de almacenamiento", async () => {
  const pedidos = [];
  const api = entorno(async (url, opts) => {
    pedidos.push([url, opts.redirect]);
    return new Response(bytes);
  });
  assert.equal((await api.descargarBlobOriginal(proxy(imagen))).type, "image/webp");
  for (const url of [proxy(proxy(imagen)), "/api/paginas", "https://app.vercel.app/a", "https://b.r2.dev/x"]) {
    await assert.rejects(api.descargarBlobOriginal(url));
  }
  assert.deepEqual(pedidos, [[imagen, "error"]]);
});

test("Sin CORS los reintentos quedan en el CDN", async () => {
  const pedidos = [];
  const api = entorno(async url => { pedidos.push(url); throw new TypeError("CORS"); });
  await assert.rejects(api.descargarBlobOriginal(proxy(imagen)), /directa/);
  assert.deepEqual(pedidos, [imagen, imagen, imagen]);
});

test("Android y Windows usan su puente para los bytes", async () => {
  const llamadas = [];
  const web = [];
  for (const puente of [
    { Capacitor: { Plugins: { Fuentes: { traerImagen: async ({ url }) => {
      llamadas.push(url); return { data: bytes.toString("base64") };
    } } } } },
    { __TAURI__: { core: { invoke: async (nombre, { url }) => {
      assert.equal(nombre, "traer_imagen"); llamadas.push(url); return bytes;
    } } } },
  ]) {
    const api = entorno(url => web.push(url), puente, true);
    assert.equal((await api.descargarBlobOriginal(proxy(imagen))).size, bytes.length);
  }
  assert.deepEqual(llamadas, [imagen, imagen]);
  assert.deepEqual(web, []);
});

test("MangaDex mantiene la calidad y descarta capítulos externos", async () => {
  const id = "12345678-1234-1234-1234-123456789abc";
  const api = entorno(async url => {
    assert.equal(url, "https://api.mangadex.org/at-home/server/" + id);
    return Response.json({ baseUrl: "https://a.mangadex.network", chapter: {
      hash: "abc", data: ["1.png"], dataSaver: ["1.jpg"],
    } });
  });
  await assert.rejects(api.descargarPaginasMd(id, "https://example.org"));
  assert.deepEqual(await api.descargarPaginasMd(id, null), ["https://a.mangadex.network/data/abc/1.png"]);
});

test("Olympus rechaza capítulos distintos aunque coincida el número", async () => {
  const api = entorno(async url => {
    assert.equal(url, "https://olympusxyz.com/api/capitulo/serie/2?type=comic");
    return Response.json({ chapter: { id: 5, pages: [imagen] } });
  }, {}, true);
  await assert.rejects(api.capituloNativoDirecto(4, "serie", "comic", "2", true));
  assert.deepEqual((await api.capituloNativoDirecto(5, "serie", "comic", "2", true)).pages, [imagen]);
});
