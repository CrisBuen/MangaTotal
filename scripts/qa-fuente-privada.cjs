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
        userAgent: movil ? "Mozilla/5.0 Android MangaTotalApp/35 MangaTotalChannel/" + canal : "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        viewport: movil ? { width: 360, height: 800 } : { width: 1280, height: 840 },
        serviceWorkers: "block",
      });
      if (id) await context.addCookies([{ url, name: "lector_total_session",
        value: await sealData({ userId: id, isAdmin: true, sessionVersion: 1 }, { password: process.env.SESSION_SECRET }) }]);
      let solicitudes = 0;
      await context.route("**/*", route => {
        const u = new URL(route.request().url());
        if (u.origin === url) {
          if (u.pathname === "/api/auth/me") return route.fulfill({ json: { show_adult_content: true } });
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
      const respuesta = await page.goto(url + "/lectura-privada", { waitUntil: "domcontentloaded" });
      if (!permitido) {
        assert.ok(!id ? page.url().includes("/login") : respuesta.status() === 404, id + " " + canal + " " + respuesta.status());
        assert.doesNotMatch(await page.content(), /codearctraducciones|Code Arc Mangas/i);
        assert.equal(solicitudes, 0);
      } else {
        assert.equal(respuesta.status(), 200);
        const marco = page.frameLocator("iframe[title='Code Arc Mangas']");
        await marco.getByRole("button", { name: "Buscar manga" }).first().waitFor();
        // La confirmación de edad y cookies le corresponde al titular.
        if (process.env.CODEARC_LIVE === "1") await marco.getByText("¿Eres mayor de edad?").first().waitFor();
        assert.ok(solicitudes > 0);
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
