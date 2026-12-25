const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
require.extensions[".ts"] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
const filename = path.join(__dirname, "../lib/piece-regularization-status.ts");
const loaded = new Module(filename, module);
loaded.filename = filename;
loaded.paths = Module._nodeModulePaths(path.dirname(filename));
loaded._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
const { allocationStatus, reservationStatus } = loaded.exports;
test("annulation partielle puis consommation", () => {
  assert.equal(allocationStatus({ quantity: 10, cancelledQuantity: 3, returnedQuantity: 0, consumedQuantity: 0 }), "ACTIVE");
  assert.equal(allocationStatus({ quantity: 10, cancelledQuantity: 3, returnedQuantity: 0, consumedQuantity: 7 }), "CONSUMED");
});
test("annulation partielle puis retour physique", () => {
  assert.equal(allocationStatus({ quantity: 10, cancelledQuantity: 3, returnedQuantity: 7, consumedQuantity: 0 }), "RETURNED");
  assert.equal(allocationStatus({ quantity: 10, cancelledQuantity: 10, returnedQuantity: 0, consumedQuantity: 0 }), "CANCELLED");
});
test("mixte retourné consommé et réservation régularisée", () => {
  assert.equal(allocationStatus({ quantity: 10, cancelledQuantity: 2, returnedQuantity: 3, consumedQuantity: 5 }), "REGULARIZED");
  assert.equal(reservationStatus({ quantity: 10, releasedQuantity: 4, consumedQuantity: 6 }), "REGULARIZED");
});
