// Ejecutar sobre next build. Servidor efímero con sesiones ficticias, sin Postgres.
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { sealData } = require("iron-session");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
process.env.NODE_ENV = "production";
process.env.SESSION_SECRET = require("node:crypto").randomBytes(48).toString("hex");
process.env.DATABASE_URL = "postgresql://qa@127.0.0.1:1/qa";
const cuenta = { nickname: "Nycks", isAdmin: true, emailVerifiedAt: new Date(), showAdultContent: true, sessionVersion: 1 };
const casos = [null, cuenta, { ...cuenta, nickname: "Otro" }, { ...cuenta, isAdmin: false },
  { ...cuenta, emailVerifiedAt: null }, { ...cuenta, showAdultContent: false }, { ...cuenta, sessionVersion: 2 }];
globalThis.prisma = { user: { findUnique: async ({ where: { id } }) => casos[id] && { ...casos[id], id } } };
let fila;
Object.assign(globalThis.prisma, {
  // También se recibe el guardado al salir del lector mediante sendBeacon.
  readingProgress: { upsert: async ({ create }) => create },
  readChapter: { upsert: async ({ create }) => create },
  chapter: {
    findUnique: async () => ({ id: 1, number: 1, seriesId: 1, pageCount: 1, title: "Prueba",
      series: { title: "Prueba", slug: "prueba", type: "normal" },
      pages: [{ pageNumber: 1, filePath: "prueba.png", width: 500, height: 700 }] }),
    findFirst: async () => null,
  },
  externalSeries: {
    findUnique: async () => fila,
    findMany: async ({ where }) => fila && !where.source && where.userId === fila.userId ? [fila] : [],
    upsert: async ({ create, update }) => {
      fila = fila ? { ...fila, ...update } : { id: 8, chapterProgress: [], ...create };
      return fila;
    },
  },
  externalChapterProgress: { upsert: async ({ create }) => { fila.chapterProgress = [create]; } },
  $transaction: fn => fn(globalThis.prisma),
});
const red = globalThis.fetch;
if (!process.env.CODEARC_LIVE) globalThis.fetch = async (input, init) => {
  const u = new URL(input.url ?? input);
  if (u.hostname !== "mangas.codearctraducciones.com") return red(input, init);
  const datos = JSON.stringify({ mangaSlugValue: "005447", chapters: [{ numero: "1", is_exclusive: false }], mainGrupo: null });
  return new Response(u.pathname === "/list"
    ? '<a aria-label="Obra" href="https://mangas.codearctraducciones.com/005447">Obra</a>'
    : '<h1>Obra</h1><script>self.__next_f.push(' + JSON.stringify([1, datos]) + ')</script>');
};
const app = require("next")({ dev: false });

async function probar() {
  await app.prepare();
  const servidor = createServer(app.getRequestHandler());
  await new Promise(resolve => servidor.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + servidor.address().port;
  const browser = await chromium.launch({ executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
  try {
    for (const [id, canal] of [[0,"local"],[2,"local"],[3,"local"],[4,"local"],[5,"local"],[6,"local"],[1,"play"],[1,"local"],[1,"windows"]]) {
      const permitido = id === 1 && canal !== "play";
      const movil = canal !== "windows";
      const context = await browser.newContext({
        userAgent: movil ? "Mozilla/5.0 Android MangaTotalApp/" + require("../mobile/version.json").versionCode + " MangaTotalChannel/" + canal : "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        viewport: movil ? { width: 360, height: 800 } : { width: 1280, height: 840 },
        serviceWorkers: "block",
      });
      if (id) await context.addCookies([{ url, name: "lector_total_session",
        value: await sealData({ userId: id, isAdmin: true, sessionVersion: 1 }, { password: process.env.SESSION_SECRET }) }]);
      const permiso = await context.request.get(url + "/api/lectura-privada/permiso", {
        headers: { "X-Cuenta": String(id) }, maxRedirects: 0
      });
      if (permitido && movil) {
        assert.equal(permiso.status(), 204);
        const ajena = await context.request.get(url + "/api/lectura-privada/permiso", { headers: { "X-Cuenta": "2" } });
        assert.equal(ajena.status(), 404);
      } else assert.ok(!permiso.ok());
      // Simular solo el puente de ML Kit. El lector, Canvas y la caché son reales.
      const real = Boolean(process.env.BERGAMOT_DIR);
      await context.addInitScript(real => {
        window.procesadas = 0;
        window.Capacitor = { Plugins: { Traduccion: {
          procesar: async ({ idioma, imagen, intermedio }) => {
            if (!["en", "ja", "ko", "zh"].includes(idioma) || !imagen.startsWith("/9j/")) throw Error("Recorte no válido");
            window.procesadas++;
            if (intermedio) return { bloques: [
              { x: 320, y: 120, w: 120, h: 100, texto: "Grandpa we're here!",
                lineas: [[325,125,110,22,"#ffffff"],[332,150,90,22,"#ffffff"],[330,185,100,30,"#ffffff"]] },
              { x: 60, y: 325, w: 210, h: 110, texto: "You have leveled up!",
                lineas: [[60,325,210,110,"#ffffff"]] },
              { x: 60, y: 100, w: 200, h: 135, texto: "Can you give me a hand?",
                lineas: [[65,100,190,60,"#ffffff"],[95,175,140,60,"#ffffff"]] }
            ] };
            return { bloques: [
              { x: 80, y: 100, w: 120, h: 50, texto: "Hola" },
              { x: 415, y: 100, w: 34, h: 290, texto: "a casa" },
              { x: 460, y: 100, w: 34, h: 290, texto: "Regresamos" },
              { x: 100, y: 500, w: 46, h: 42, texto: "Sí" },
              { x: 152, y: 500, w: 40, h: 42, texto: "No" },
              { x: 90, y: 580, w: 30, h: 32, texto: "Una frase que no cabe en este globo tan pequeño" },
              { x: 40, y: 650, w: 100, h: 140, texto: "Un mensaje largo para un diálogo pequeño" },
              { x: 135, y: 750, w: 125, h: 160, texto: "Otra frase" },
            ] };
          },
          liberar: async () => {},
        } } };
        if (real) {
          window.Capacitor.convertFileSrc = p => location.origin + "/_capacitor_file_" + p;
          window.modelos = 0;
          window.Capacitor.Plugins.Traduccion.modelo = async () => {
            window.modelos++;
            return { directorio: "/prueba" };
          };
        }
      }, real);
      let solicitudes = 0;
      await context.route("**/*", route => {
        const u = new URL(route.request().url());
        if (u.origin === url) {
          if (real && u.pathname.startsWith("/_capacitor_file_/prueba/")) {
            const archivo = u.pathname.split("/").pop();
            const raiz = archivo.endsWith(".bin") ? process.env.BERGAMOT_DIR :
              "mobile/node_modules/@browsermt/bergamot-translator/worker";
            return route.fulfill({ path: require("node:path").join(raiz, archivo) });
          }
          if (u.pathname === "/api/auth/me") return route.fulfill({ json: { id, show_adult_content: true } });
          if (u.pathname === "/api/externo/series") return route.fulfill({ json: { series: [], total: 0 } });
          if (u.pathname.startsWith("/api/")) return route.fulfill({ json: [] });
          return route.continue();
        }
        if (u.hostname === "mangas.codearctraducciones.com") {
          solicitudes++;
          if (process.env.CODEARC_LIVE === "1" && permitido && !["image","media","font"].includes(route.request().resourceType())) return route.continue();
          return route.fulfill({ contentType: "text/html", body: "<button>Buscar manga</button>" });
        }
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      // El traductor se ofrece también a usuarios sin permisos de administración ni +18.
      if ([2, 3, 5].includes(id) || canal === "play") {
        await page.goto(url + "/leer/1?page=1");
        await page.getByRole("button", { name: "Ajustes de lectura" }).click();
        await page.getByLabel("Traducir al español").waitFor();
      }
      const respuesta = await page.goto(url + "/lectura-privada", { waitUntil: "domcontentloaded" });
      if (!permitido) {
        assert.ok(!id ? page.url().includes("/login") : respuesta.status() === 404, id + " " + canal + " " + respuesta.status());
        assert.doesNotMatch(await page.content(), /codearctraducciones|Code Arc Mangas/i);
        assert.equal(solicitudes, 0);
      } else {
        assert.equal(respuesta.status(), 200);
        assert.equal(await page.locator("iframe").count(), 0);
        await page.locator('a[href^="?obra="]').first().waitFor();
        fila = null;
        await page.goto(url + "/lectura-privada?obra=005447");
        await page.getByText("☆ Favoritos", { exact: true }).click();
        await page.getByText("★ En favoritos", { exact: true }).waitFor();
        assert.equal(fila.saved, true);
        await page.locator("select").selectOption("1");
        await page.getByRole("spinbutton").fill("2");
        await page.getByText("Guardar avance", { exact: true }).click();
        await page.getByText("Guardado · Cap. 1 · Pág. 2").waitFor();
        await page.reload();
        assert.equal(await page.getByRole("spinbutton").inputValue(), "2");
        assert.equal(await page.locator('a[href$="/reader/005447/1/paginated/2"]').count(), 1);
        await page.getByText("★ En favoritos", { exact: true }).waitFor();
        assert.equal(fila.saved, true);
        assert.equal(fila.userId, 1);
        const png = await page.evaluate(() => {
          const c = document.createElement("canvas");
          c.width = 600; c.height = 1500;
          const ctx = c.getContext("2d");
          ctx.fillStyle = "white"; ctx.fillRect(0, 0, c.width, c.height);
          ctx.fillStyle = "black"; ctx.font = "36px sans-serif"; ctx.fillText("Hello", 80, 130);
          return c.toDataURL().split(",")[1];
        });
        if (movil) {
          const sitio = await context.newPage();
          const ruta = "/reader/005447/1/cascade";
          await sitio.route("**/*", r => r.fulfill({ contentType: "text/html", body:
            '<script type="application/json">{"totalPages":2}</script><div data-reader-media="true"></div>' }));
          await sitio.goto("https://mangas.codearctraducciones.com" + ruta);
          const adaptador = require("node:fs").readFileSync("mobile/patches/lecturaPrivada.js", "utf8");
          const extraer = i => sitio.evaluate(adaptador + '("' + ruta + '",' + i + ')');
          assert.equal(await extraer(0), null);
          await sitio.evaluate(async png => {
            for (let i = 0; i < 2; i++) {
              const img = new Image();
              img.src = "data:image/png;base64," + png;
              document.querySelector("[data-reader-media]").append(img);
              await img.decode();
            }
          }, png);
          const paginas = [await extraer(0), await extraer(1)];
          assert.equal(paginas[0].total, 2);
          assert.equal(paginas[1].alto, 1500);
          await sitio.locator("img").last().evaluate(img => img.remove());
          assert.equal(await extraer(1), null);
          await sitio.close();
          await page.addInitScript(paginas => {
            document.addEventListener("DOMContentLoaded", () => {
              window.Capacitor.Plugins.LecturaPrivada = {
                abrir: async ({ cuenta, obra, capitulo, confirmar }) => {
                  if (!confirmar || cuenta !== 1 || obra !== "005447" || capitulo !== "1") throw Error("Obra incorrecta");
                  return paginas[0];
                },
                siguiente: async () => window.incompleto ? { ...paginas[1], total: 3 } :
                  window.corrupta ? { ...paginas[1], datos: "data:image/png;base64,AA==" } : paginas[1],
                finalizar: async ({ completo }) => {
                  window.confirmado = completo;
                  if (!completo) await new Promise(resolve => { window.salirDelSitio = resolve; });
                },
                cerrar: async () => { window.cerrado = true; },
              };
            });
          }, paginas);
          await page.reload();
          await page.evaluate(() => { window.incompleto = true; });
          await page.getByText("Leer en MangaTotal · Cap. 1", { exact: true }).click();
          await page.waitForFunction(() => window.confirmado === false);
          assert.equal(await page.evaluate(() => !!window.cerrado), false);
          await page.evaluate(() => window.salirDelSitio());
          await page.getByText(/No se pudo abrir el capítulo completo/).waitFor();
          assert.equal(fila.lastPageNumber, 2);
          await page.evaluate(() => {
            window.incompleto = window.cerrado = false;
            window.confirmado = undefined;
            window.corrupta = true;
          });
          await page.getByText("Leer en MangaTotal · Cap. 1", { exact: true }).click();
          await page.waitForFunction(() => window.confirmado === false);
          assert.equal(await page.evaluate(() => !!window.cerrado), false);
          await page.evaluate(() => window.salirDelSitio());
          await page.getByText(/No se pudo abrir el capítulo completo/).waitFor();
          await page.evaluate(() => { window.corrupta = false; });
          await page.getByText("Leer en MangaTotal · Cap. 1", { exact: true }).click();
          await page.getByText("Cap. 1 · 2 / 2").waitFor();
          assert.equal(await page.evaluate(() => window.confirmado), true);
          await page.getByText("← Ficha", { exact: true }).click();
          await page.getByRole("spinbutton").waitFor();
          await page.goto(url + "/lectura-privada?obra=005447&continuar=1");
          await page.getByText("Cap. 1 · 2 / 2").waitFor();
          await page.getByText("← Ficha", { exact: true }).click();
          await page.getByRole("spinbutton").waitFor();
        }
        const zip = new (require("jszip"))();
        for (let n = 1; n <= 2; n++) zip.file(n + ".png", Buffer.from(png, "base64"));
        await page.locator('input[type="file"]').setInputFiles({
          name: "prueba.cbz", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" })
        });
        await page.locator('[data-page="2"] img').waitFor();
        await page.getByRole("button", { name: "Ajustes de lectura" }).click();
        const idioma = page.getByLabel("Traducir al español");
        if (movil) {
          if (real) {
            await idioma.selectOption("en");
            const frase = page.locator('[data-traduccion] button[aria-label*="echarme una mano"]').first();
            await frase.waitFor({timeout: 30000}).catch(async error => {
              console.error(await page.locator('section:has(select[aria-label]), section:has(input[type="checkbox"])').allTextContents(),
                await page.locator("[data-traduccion] button").evaluateAll(lista => lista.map(b => b.ariaLabel)));
              throw error;
            });
            assert.equal(await frase.locator("rect").count(), 2);
            await page.locator('[data-traduccion] button[aria-label*="Has subido de nivel"]').first().waitFor({ timeout: 5000 });
            console.log("Bergamot real:", await frase.getAttribute("aria-label"));
            const llegada = page.locator('[data-traduccion] button[aria-label="¡Abuelo, ya llegamos!"]').first();
            assert.equal(await llegada.locator("rect").count(), 3);
            await idioma.selectOption("");
            await page.locator("[data-traduccion]").first().waitFor({ state: "detached" });
            const inicioCache = performance.now();
            await idioma.selectOption("en");
            await llegada.waitFor({ timeout: 5000 });
            assert.deepEqual(await page.evaluate(() => [window.procesadas, window.modelos]), [1, 1]);
            console.log("Reapertura en Edge sin repetir OCR ni modelo (ms)", Math.round(performance.now() - inicioCache));
            await idioma.selectOption("");
            await page.locator("[data-traduccion]").first().waitFor({ state: "detached" });
            await page.getByLabel("Usar Bergamot").uncheck();
            await page.evaluate(() => { window.procesadas = 0; });
          }
          await idioma.selectOption("ja");
          await page.locator("[data-traduccion] button").first().waitFor();
          const cajas = await page.locator("[data-traduccion]").first().evaluate(capa => {
            const lista = [...capa.querySelectorAll("button")];
            const rects = lista.map(b => b.getBoundingClientRect());
            return {
              total: lista.length,
              junto: lista.some(b => b.getAttribute("aria-label") === "Regresamos a casa"),
              pequeno: rects[3].width / capa.clientWidth,
              completo: lista.every(b => getComputedStyle(b).backgroundColor === "rgba(0, 0, 0, 0)" &&
                b.querySelector("svg text") && !b.textContent.includes("文") &&
                [...b.querySelectorAll("text")].map(t => t.textContent).join(" ") === b.ariaLabel),
              solapados: rects.some((r,i) => rects.slice(i+1).some(s =>
                Math.min(r.right,s.right) - Math.max(r.left,s.left) > 0.1 &&
                Math.min(r.bottom,s.bottom) - Math.max(r.top,s.top) > 0.1)),
              desborde: lista.some(b => [...b.querySelectorAll("text")].some(t => {
                const r = t.getBoundingClientRect(), zona = b.getBoundingClientRect();
                return r.left < zona.left - 1 || r.right > zona.right + 1 ||
                  r.top < zona.top - 1 || r.bottom > zona.bottom + 1;
              })),
            };
          });
          assert.equal(cajas.total, 7);
          assert.ok(cajas.junto && cajas.completo && cajas.pequeno <= 0.068);
          assert.ok(!cajas.solapados && !cajas.desborde, JSON.stringify(cajas));
          for (const origen of ["en", "ko", "zh", "ja"]) {
            await idioma.selectOption("");
            await page.locator("[data-traduccion]").first().waitFor({ state: "detached" });
            await idioma.selectOption(origen);
            const mini = page.locator('[data-traduccion] button[aria-label^="Una frase"] svg').first();
            await mini.waitFor();
            const contenido = await mini.locator("text").allTextContents();
            assert.equal(contenido.join(" ").replace(/- /g, ""), "Una frase que no cabe en este globo tan pequeño");
          }
          assert.equal(await page.evaluate(() => window.procesadas), 4);
        } else assert.equal(await idioma.count(), 0);
        if (movil) {
          await page.getByText("RTL", { exact: true }).click();
          await page.locator('[data-od-id="rtl-reader"] [data-traduccion] button').first().waitFor();
          // Una traducción sobre el lateral debe abrir su texto, sin cambiar de página.
          const diminuto = page.locator('[data-od-id="rtl-reader"] [data-traduccion] button').nth(4);
          await diminuto.click();
          await page.getByText("Una frase que no cabe en este globo tan pequeño", { exact: true }).click();
          await page.getByText("Cap. 1 · 2 / 2").waitFor();
          await page.getByRole("button", { name: "Página anterior" }).click({ position: { x: 10, y: 90 } });
          await page.getByText("Cap. 1 · 1 / 2").waitFor();
          await page.waitForFunction(() => document.querySelector('[data-od-id="rtl-reader"] img')?.complete);
          await page.waitForTimeout(3000);
          assert.equal(fila.lastPageNumber, 1);
          await page.getByRole("button", { name: "Página siguiente" }).click();
          await page.getByText("Cap. 1 · 2 / 2").waitFor();
        } else await page.getByText("Cerrar", { exact: true }).click();
        await page.getByText("← Ficha", { exact: true }).click();
        await page.getByRole("spinbutton").waitFor();
        if (movil) await page.getByText("Guardado · Cap. 1 · Pág. 2").waitFor();
      }
      if (id && !permitido) {
        const ficha = await context.request.get(url + "/lectura-privada?obra=005447");
        assert.equal(ficha.status(), 404);
      }
      if (id) {
        const api = await context.request.get(url + "/api/externo/biblioteca?privada=1");
        const obras = await api.json();
        assert.equal(obras.length, permitido ? 1 : 0);
        if (permitido) {
          assert.equal(obras[0].last_page_number, 2);
          assert.equal(obras[0].href, "/lectura-privada?obra=005447");
        }
      }
      if (id === 1 || id === 2) {
        for (const ruta of ["/lectura/descubrir","/explorar","/fuentes"]) {
          await page.goto(url + ruta, { waitUntil: "load" });
          const acceso = page.locator('a[href="/lectura-privada"]');
          if (permitido) await acceso.waitFor();
          else assert.equal(await acceso.count(), 0);
        }
      }
      console.log("OK", id, canal, permitido ? "permitido" : "denegado");
      await context.close();
    }
  } finally {
    await browser.close();
    servidor.close();
  }
}
probar().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
