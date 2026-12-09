// Datos ficticios con identificadores distintos por fuente y un destino ya empezado.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
function cargar(ruta, dependencias = {}) {
  const mod = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(ruta, "utf8"), { compilerOptions: { module: 1, target: 9 } }).outputText;
  new Function("module", "exports", "require", js)(mod, mod.exports, nombre => dependencias[nombre] ?? require(nombre));
  return mod.exports;
}
const { emparejarCapitulos } = cargar("src/lib/migracionCapitulos.ts");
const caps = (prefijo) => Array.from({ length: 100 }, (_, i) => ({ id: prefijo + (i + 1), nombre: String(i + 1) }));
const equivalencias = emparejarCapitulos(caps("A"), caps("B"));
test("migra 80 de 100, conserva la página y combina lecturas previas del destino", async () => {
  const original = { id: 1, saved: true, lastChapterId: "A80", lastChapterName: "80", lastPageNumber: 7,
    chapterProgress: caps("A").slice(0, 80).map(c => ({ chapterId: c.id, pageNumber: c.id === "A80" ? 7 : 1 })) };
  const previa = { id: 2, saved: false, chapterProgress: [{ chapterId: "B8", pageNumber: 9 }, { chapterId: "B93", pageNumber: 3 }] };
  let borrada = false, serie;
  const tx = {
    externalSeries: {
      findUnique: async q => q.where.userId_source_externalId.source === "ikigai" ? original : previa,
      upsert: async q => { serie = q.update; return previa; },
      delete: async () => { borrada = true; },
    },
    externalChapterProgress: { createMany: async q => previa.chapterProgress.push(...q.data) },
  };
  const { POST } = cargar("src/app/api/externo/migrar/route.ts", {
    "@/lib/auth": { getSessionUser: async () => ({ id: 9 }) },
    "@/lib/db": { db: { $transaction: f => f(tx) } },
    "@/lib/resolverBiblioteca": { resolverIdBiblioteca: async (_u, _s, id) => id },
    "@/lib/externas": cargar("src/lib/externas.ts"),
  });
  const enviar = equivalencias => POST({ json: async () => ({ origen: { source: "ikigai", externalId: "obra" },
    destino: { source: "olympus", externalId: "otra", title: "Obra" }, equivalencias }) });
  assert.equal((await enviar([])).status, 409);
  assert.equal(borrada, false);
  assert.equal(serie, undefined);
  assert.equal((await enviar([...equivalencias.values()])).status, 200);
  assert.equal(borrada, true);
  assert.equal(serie.saved, true);
  assert.equal(serie.lastChapterId, "B80");
  assert.equal(serie.lastPageNumber, 7);
  assert.equal(previa.chapterProgress.length, 81);
  assert.equal(previa.chapterProgress.find(c => c.chapterId === "B8").pageNumber, 9);
  assert.equal(previa.chapterProgress.some(c => c.chapterId === "B81"), false);
});
test("no confunde capítulos decimales, extras o dos capítulos con el mismo número", () => {
  const origen = [{ id: "leido", nombre: "Capítulo 8,5", versiones: ["otra-edicion"] }];
  const destino = [{ id: "ocho", nombre: "8" }, { id: "extra", nombre: "8.5" }];
  assert.equal(emparejarCapitulos(origen, destino).get("otra-edicion").destino, "extra");
  assert.equal(emparejarCapitulos(origen, [...destino, { id: "ambiguo", nombre: "8.50" }]).size, 0);
});
