const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const filename = path.join(__dirname, "../lib/ordre-montage-validation.ts");
const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = new Module(filename, module);
loaded.filename = filename;
loaded.paths = Module._nodeModulePaths(path.dirname(filename));
loaded._compile(compiled, filename);
const { transmitOrdresMontageSchema: schema } = loaded.exports;

test("accepte une transmission groupée avec composition facultative", () => {
  const result = schema.safeParse({ orders: [
    { commandeId: " cmd-1 ", numeroChassisId: " vin-1 " },
    { commandeId: "cmd-1", numeroChassisId: "vin-2", partListVersionId: "v1" },
  ] });
  assert.equal(result.success, true);
  assert.deepEqual(result.data.orders[0], { commandeId: "cmd-1", numeroChassisId: "vin-1" });
});

test("refuse une transmission vide ou sans VIN", () => {
  assert.equal(schema.safeParse({ orders: [] }).success, false);
  assert.equal(schema.safeParse({ orders: [{ commandeId: "cmd", numeroChassisId: " " }] }).success, false);
});

test("refuse le même VIN dans deux lignes même après trim", () => {
  assert.equal(schema.safeParse({ orders: [
    { commandeId: "cmd", numeroChassisId: "vin-1" },
    { commandeId: "cmd", numeroChassisId: " vin-1 " },
  ] }).success, false);
});

test("refuse une identité d'émetteur ou un véhicule fourni par le client", () => {
  assert.equal(schema.safeParse({ orders: [
    { commandeId: "cmd", numeroChassisId: "vin", transmittedById: "other" },
  ] }).success, false);
  assert.equal(schema.safeParse({ orders: [
    { commandeId: "cmd", numeroChassisId: "vin", voitureId: "car" },
  ] }).success, false);
});
