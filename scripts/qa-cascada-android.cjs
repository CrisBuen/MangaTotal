// Ejecutar luego de next build. El lector y el desplazamiento son reales, la fuente es local.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
process.env.NODE_ENV = "production";
process.env.SESSION_SECRET = require("node:crypto").randomBytes(48).toString("hex");
process.env.DATABASE_URL = "postgresql://qa@127.0.0.1:1/qa";
(async () => {
  const app = require("next")({ dev: false });
  await app.prepare();
  const server = require("node:http").createServer(app.getRequestHandler());
  await new Promise(r => server.listen(0,"127.0.0.1",r));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
  try {
    const page = await browser.newPage({ viewport:{width:360,height:800},isMobile:true,hasTouch:true,userAgent:"Mozilla/5.0 (Linux; Android 14) MangaTotalApp/41 MangaTotalChannel/local",serviceWorkers:"block" });
    page.on("pageerror",e=>console.error(e.message));
    let total = 36;
    await page.route("**/*",r=>{
      const u = new URL(r.request().url());
      if (u.pathname.startsWith("/api/externo/olympus/capitulo/")) return r.fulfill({json:{id: Number(u.pathname.split("/").pop()),name:"164",slug:"demo",url_original:"https://example.org/",pages:Array.from({length:total},(_,i)=>base+"/prueba/"+(i+1))}});
      if (u.pathname.startsWith("/prueba/")) {
        const n = Number(u.pathname.split("/").pop());
        return r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="'+(n===1?1:n%4===0?14000:1500)+'"><text y="50">'+n+'</text></svg>'});
      }
      if (u.pathname.startsWith("/api/")) return r.fulfill({status:401,json:{}});
      return u.origin===base ? r.continue() : r.abort();
    });
    await page.goto(base+"/leer-externo/olympus/101?slug=demo&cap=164&tipo=comic");

    const paginas = page.locator('[data-od-id="cascade-reader"] > [data-page]');
    await paginas.last().waitFor({state:"attached"});
    assert.equal(await paginas.count(),36);
    const ir = async n => {
      const fila = paginas.nth(n-1);
      await fila.evaluate(el=>el.scrollIntoView({block:"start"}));
      await page.waitForFunction(n => document.querySelector('[data-page="' + n + '"] img')?.naturalWidth === 1000,n,{timeout:5000});
      const esperado = n===1 ? 1 : n%4===0 ? 14000 : 1500;
      await page.waitForFunction(({n,esperado})=>{
        const el = document.querySelector('[data-page="' + n + '"]');
        return Math.abs(el.offsetHeight - el.offsetWidth*esperado/1000) < 2;
      },{n,esperado},{timeout:5000});
    };
    await ir(1);
    const comprobar = async () => {
      assert.ok(await paginas.evaluateAll(els => els.slice(1).every(el => el.offsetHeight >= el.offsetWidth/2)),
        "Una franja inicial no debe ocultar las páginas pendientes");
      assert.ok(await paginas.locator("img").count() < 15, "Conservar la carga por proximidad de Android");
    };
    await comprobar();
    // Simular un WebView que no reserva la proporción de las páginas sin imagen.
    await page.addStyleTag({content:"[data-page]{aspect-ratio:auto !important}"});
    await comprobar();
    for (let n=2; n<=36; n++) await ir(n);
    await page.setViewportSize({width:410,height:860});
    for (const n of [36,18,4,2,35]) await ir(n);
    await comprobar();
    assert.ok(await paginas.evaluateAll(els => els.every((el,i) => !i ||
      Math.abs(el.getBoundingClientRect().top - els[i-1].getBoundingClientRect().bottom) < 1)));
    total = 3;
    await page.goto(base+"/leer-externo/olympus/102?slug=demo&cap=164&tipo=comic&page=28");
    await page.getByText(/3 páginas recibidas/).waitFor({state:"attached",timeout:5000});
    assert.equal(await page.getByText(/Fin del capítulo/).count(),0);
    assert.equal(new URL(page.url()).searchParams.get("page"),"28");
    total = 36;
    await page.getByRole("button",{name:"Reintentar",exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll("[data-page]").length === 36,null,{timeout:7000});
    assert.equal(await page.getByText(/Fin del capítulo/).count(),1);
    console.log("OK: 36 páginas, separador inicial, tiras largas, cambio de ancho y saltos de lectura");
  } finally {await browser.close();server.close();}
})().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)});
