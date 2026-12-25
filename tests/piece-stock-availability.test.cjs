const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
function load(name) {
  const filename = path.join(__dirname, `../lib/${name}.ts`);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded._compile(compiled, filename);
  return loaded.exports;
}
require.extensions[".ts"] = (mod, filename) => {
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  mod._compile(compiled, filename);
};
const { calculateStockAvailability, calculateOrderAvailability } = load("piece-stock-availability");
const fixture = () => ({ stocks: [{ pieceReferenceId: "p", quantity: 100 }],
  reservations: [{ id: "r", ordreMontageId: "o", pieceReferenceId: "p", quantity: 30,
    releasedQuantity: 0, consumedQuantity: 0 }],
  allocations: [{ reservationId: "r", pieceReferenceId: "p", quantity: 20,
    cancelledQuantity: 0, returnedQuantity: 0, consumedQuantity: 0, hasHandoff: true }] });
test("distingue comptable, physique, réservé et libre", () => {
  assert.deepEqual(calculateStockAvailability(fixture())[0], { pieceReferenceId: "p",
    accountingStock: 100, physicalAtStore: 80, reservedRemaining: 30, freeStock: 70 });
});
test("une consommation et un retour partiels ne changent pas artificiellement le libre", () => {
  const data = fixture(); data.stocks[0].quantity = 85;
  data.reservations[0].consumedQuantity = 15;
  data.allocations[0].consumedQuantity = 15;
  assert.equal(calculateStockAvailability(data)[0].freeStock, 70);
  data.reservations[0].releasedQuantity = 5;
  data.allocations[0].returnedQuantity = 5;
  assert.deepEqual(calculateStockAvailability(data)[0], { pieceReferenceId: "p",
    accountingStock: 85, physicalAtStore: 85, reservedRemaining: 10, freeStock: 75 });
});
test("la disponibilité de l'ordre inclut sa réservation et distingue le consommé", () => {
  const result = calculateOrderAvailability(fixture(), "o", [{ pieceReferenceId: "p", quantity: 30 }]);
  assert.equal(result[0].availableToCompleteOrder, 100);
  assert.equal(result[0].reservedForOrder, 30);
  assert.equal(result[0].missing, 0);
});
test("refuse des compteurs incohérents", () => {
  const data = fixture(); data.reservations[0].releasedQuantity = 31;
  assert.throws(() => calculateStockAvailability(data));
});
test("refuse deux allocations qui dépassent la réservation", () => {
  const data = fixture();
  data.allocations.push({ ...data.allocations[0], quantity: 20 });
  assert.throws(() => calculateStockAvailability(data));
});
test("annulation partielle avant remise sans retour fictif", () => {
  const data = fixture(); data.allocations[0].hasHandoff = false;
  data.allocations[0].cancelledQuantity = 5;
  data.reservations[0].releasedQuantity = 5;
  assert.deepEqual(calculateStockAvailability(data)[0], { pieceReferenceId: "p",
    accountingStock: 100, physicalAtStore: 100, reservedRemaining: 25, freeStock: 75 });
});
