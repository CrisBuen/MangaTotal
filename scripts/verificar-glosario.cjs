const assert = require("node:assert/strict");
const test = require("node:test");
const ts = require("typescript");
const lectura = require("node:fs").readFileSync(require.resolve("../src/components/reader/glosarioManga.ts"), "utf8");
const modulo = {};
new Function("exports", ts.transpileModule(lectura, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText)(modulo);

test("Los aciertos locales mantienen su posición entre frases de Bergamot", async () => {
  const lista = ["Hello", "YOU HAVE LEVELED UP!", "Low mana?", "SSS-rank hunter", "You gained 45 XP."];
  const salida = await modulo.traducirDialogos(lista, async pendientes => {
    assert.deepEqual(pendientes, ["Hello", "Low mana?"]);
    return ["Hola", "Poco Mana?"];
  });
  assert.deepEqual(salida, ["Hola", "¡Has subido de nivel!", "¿Poco maná?", "Cazador de rango SSS", "Has ganado 45 puntos de experiencia."]);
});

test("Sin llamadas al motor para mensajes conocidos, sin reemplazar coincidencias parciales", async () => {
  const lista = ["My skill is still on cooldown.", "You gained 1 XP!", "Quest completed!"];
  assert.deepEqual(await modulo.traducirDialogos(lista, () => assert.fail()), [
    "Mi habilidad aún no está disponible.", "¡Has ganado 1 punto de experiencia!", "¡Misión completada!"
  ]);
  assert.equal(modulo.mensajeManga("Please level up my skill"), undefined);
  assert.equal(modulo.revisarManga("From the spring", "Del manantial mana agua"), "Del manantial mana agua");
});
