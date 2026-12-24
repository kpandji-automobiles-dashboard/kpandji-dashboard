
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

// Chargement des fichiers TypeScript
function loadTypeScript(filename, dependencies = {}) {
  const source = fs.readFileSync(filename, "utf8");

  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });

  const loadedModule = new Module(filename, module);

  loadedModule.filename = filename;
  loadedModule.paths = Module._nodeModulePaths(
    path.dirname(filename),
  );

  const originalRequire = loadedModule.require.bind(loadedModule);

  loadedModule.require = (name) => {
    if (Object.hasOwn(dependencies, name)) {
      return dependencies[name];
    }

    return originalRequire(name);
  };

  loadedModule._compile(outputText, filename);

  return loadedModule.exports;
}

// Chargement de la fonction métier réelle
const businessLogic = loadTypeScript(
  path.resolve(__dirname, "../lib/montage-readiness.ts"),
);
const pieceQuantity = loadTypeScript(
  path.resolve(__dirname, "../lib/piece-quantity.ts"),
);

// Création de données valides pour chaque test
function createFixture() {
  return {
    ordre: {
      id: "ordre-1",
      commandeId: "commande-1",
      voitureId: "voiture-1",
      ordreMontageFlag: "CREER",

      Voiture: {
        voitureModelId: "modele-1",
      },

      partListVersion: {
        id: "version-1",
        voitureModelId: "modele-1",
        partLines: [
          {
            pieceReferenceId: "frein",
            quantity: 2,
          },
        ],
      },
    },

    stocks: [
      {
        pieceReferenceId: "frein",
        quantity: 4,
      },
    ],

    reservations: [
      {
        id: "reservation-1",
        pieceReferenceId: "frein",
        ordreMontageId: "ordre-1",
        quantity: 2,
        releasedQuantity: 0,
        consumedQuantity: 0,
      },
    ],

    handoffs: [
      {
        reservationId: "reservation-1",
        quantity: 2,
        equipeId: "equipe-1",
        status: "RECUE",

        equipe: {
          ordreMontageId: "ordre-1",
        },
      },
    ],
  };
}

// Création d'un faux client Prisma
function createContext(fixture = createFixture()) {
  const calls = {
    ordre: [],
    stocks: [],
    reservations: [],
    handoffs: [],
  };

  const prisma = {
    ordreMontage: {
      findUnique: async (query) => {
        calls.ordre.push(query);
        return fixture.ordre;
      },
    },

    sparePart: {
      findMany: async (query) => {
        calls.stocks.push(query);
        return fixture.stocks;
      },
    },

    pieceReservation: {
      findMany: async (query) => {
        calls.reservations.push(query);
        return fixture.reservations;
      },
    },

    pieceHandoff: {
      findMany: async (query) => {
        calls.handoffs.push(query);
        return fixture.handoffs;
      },
    },
  };

  const { checkMontageReadiness } = loadTypeScript(
    path.resolve(
      __dirname,
      "../lib/check-montage-readiness.ts",
    ),
    {
      "@/lib/prisma": { prisma },
      "./prisma": { prisma },
      "./montage-readiness": businessLogic,
      "@/lib/montage-readiness": businessLogic,
      "./piece-quantity": pieceQuantity,
    },
  );

  return {
    calls,
    run: () => checkMontageReadiness("ordre-1"),
  };
}

// ==========================================
// GROUPE 1 : ORDRE ET LISTE DE PIECES
// ==========================================

test("ordre de montage inexistant", async () => {
  const fixture = createFixture();
  fixture.ordre = null;

  const { run, calls } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "DONNEES_INVALIDES");
  assert.equal(calls.stocks.length, 0);
  assert.equal(calls.reservations.length, 0);
  assert.equal(calls.handoffs.length, 0);
});

test("liste de pièces absente", async () => {
  const fixture = createFixture();
  fixture.ordre.partListVersion = null;

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "LISTE_ABSENTE");
});

test("liste de pièces vide", async () => {
  const fixture = createFixture();
  fixture.ordre.partListVersion.partLines = [];

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "LISTE_ABSENTE");
});

test("modèle de la liste incompatible", async () => {
  const fixture = createFixture();
  fixture.ordre.partListVersion.voitureModelId = "modele-2";

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "DONNEES_INVALIDES");
});

test("véhicule sans modèle", async () => {
  const fixture = createFixture();
  fixture.ordre.Voiture.voitureModelId = null;

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "DONNEES_INVALIDES");
});

// ==========================================
// GROUPE 2 : STOCKS ET RESERVATIONS
// ==========================================

test("pièce absente du stock", async () => {
  const fixture = createFixture();
  fixture.stocks = [];

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "PIECES_MANQUANTES");
  assert.equal(result.issues[0].reason, "PIECE_ABSENTE");
});

test("stock physique insuffisant", async () => {
  const fixture = createFixture();
  fixture.stocks[0].quantity = 1;

  const { run, calls } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "PIECES_MANQUANTES");
  assert.equal(result.issues[0].reason, "STOCK_INSUFFISANT");
  assert.equal(calls.handoffs.length, 0);
});

test("aucune réservation pour l'ordre cible", async () => {
  const fixture = createFixture();
  fixture.reservations = [];

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(
    result.issues[0].reason,
    "RESERVATION_INSUFFISANTE",
  );
});

test("quantité réservée insuffisante", async () => {
  const fixture = createFixture();
  fixture.reservations[0].quantity = 1;

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(
    result.issues[0].reason,
    "RESERVATION_INSUFFISANTE",
  );
});

test("réservation d'un autre ordre non utilisable", async () => {
  const fixture = createFixture();

  fixture.reservations[0].ordreMontageId = "ordre-2";

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(
    result.issues[0].reason,
    "RESERVATION_INSUFFISANTE",
  );
});

test("réservations concurrentes supérieures au stock", async () => {
  const fixture = createFixture();

  fixture.reservations.push({
    id: "reservation-2",
    pieceReferenceId: "frein",
    ordreMontageId: "ordre-2",
    quantity: 3,
    releasedQuantity: 0,
    consumedQuantity: 0,
  });

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.issues[0].reason, "STOCK_INSUFFISANT");
});

test("agrégation de plusieurs lignes de stock", async () => {
  const fixture = createFixture();

  fixture.stocks = [
    { pieceReferenceId: "frein", quantity: 1 },
    { pieceReferenceId: "frein", quantity: 1 },
  ];

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, true);
});

test("quantité de stock invalide", async () => {
  const fixture = createFixture();
  fixture.stocks[0].quantity = -1;

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "DONNEES_INVALIDES");
});

// ==========================================
// GROUPE 3 : REMISES ET RECEPTIONS
// ==========================================

test("remise absente", async () => {
  const fixture = createFixture();
  fixture.handoffs = [];

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "RECEPTION_NON_CONFIRMEE");
  assert.equal(result.pieceReferenceId, "frein");
});

test("quantité remise inférieure à la réservation", async () => {
  const fixture = createFixture();
  fixture.handoffs[0].quantity = 1;

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "RECEPTION_NON_CONFIRMEE");
});

test("quantité remise supérieure à la réservation", async () => {
  const fixture = createFixture();
  fixture.handoffs[0].quantity = 3;

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "RECEPTION_NON_CONFIRMEE");
});

test("équipe affectée à un autre ordre", async () => {
  const fixture = createFixture();

  fixture.handoffs[0].equipe.ordreMontageId = "ordre-2";

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "RECEPTION_NON_CONFIRMEE");
});

test("équipe non affectée à un ordre", async () => {
  const fixture = createFixture();

  fixture.handoffs[0].equipe.ordreMontageId = null;

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "RECEPTION_NON_CONFIRMEE");
});

test("remise en attente de réception", async () => {
  const fixture = createFixture();

  fixture.handoffs[0].status = "EN_ATTENTE_RECEPTION";

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "RECEPTION_NON_CONFIRMEE");
});

test("remise associée à une mauvaise réservation", async () => {
  const fixture = createFixture();

  fixture.handoffs[0].reservationId = "reservation-2";

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "RECEPTION_NON_CONFIRMEE");
});

test("remise d'un autre ordre non nécessaire", async () => {
  const fixture = createFixture();

  fixture.reservations.push({
    id: "reservation-2",
    pieceReferenceId: "frein",
    ordreMontageId: "ordre-2",
    quantity: 1,
    releasedQuantity: 0,
    consumedQuantity: 0,
  });

  const { run, calls } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, true);

  assert.deepEqual(
    calls.handoffs[0].where.reservationId.in,
    ["reservation-1"],
  );
});

test("une seule pièce non réceptionnée bloque tout le montage", async () => {
  const fixture = createFixture();

  fixture.ordre.partListVersion.partLines.push({
    pieceReferenceId: "roue",
    quantity: 4,
  });

  fixture.stocks.push({
    pieceReferenceId: "roue",
    quantity: 8,
  });

  fixture.reservations.push({
    id: "reservation-2",
    pieceReferenceId: "roue",
    ordreMontageId: "ordre-1",
    quantity: 4,
    releasedQuantity: 0,
    consumedQuantity: 0,
  });

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "RECEPTION_NON_CONFIRMEE");
  assert.equal(result.pieceReferenceId, "roue");
});

// ==========================================
// GROUPE 4 : REQUETES PRISMA
// ==========================================

test("recherche de l'ordre par son identifiant", async () => {
  const { run, calls } = createContext();

  await run();

  assert.deepEqual(calls.ordre[0].where, {
    id: "ordre-1",
  });
});

test("recherche uniquement des stocks RANGE", async () => {
  const { run, calls } = createContext();

  await run();

  assert.equal(
    calls.stocks[0].where.etapeSparePart,
    "RANGE",
  );

  assert.deepEqual(
    calls.stocks[0].where.pieceReferenceId.in,
    ["frein"],
  );
});

test("recherche des réservations ACTIVE de tous les ordres", async () => {
  const { run, calls } = createContext();

  await run();

  assert.deepEqual(calls.reservations[0].where, {
    pieceReferenceId: { in: ["frein"] },
    status: "ACTIVE",
  });

  assert.equal(calls.reservations[0].select.id, true);
  assert.equal(calls.reservations[0].select.quantity, true);
  assert.equal(calls.reservations[0].select.ordreMontageId, true);
  assert.equal(calls.reservations[0].select.pieceReferenceId, true);
});

test("recherche des remises des réservations cibles", async () => {
  const { run, calls } = createContext();

  await run();

  assert.deepEqual(
    calls.handoffs[0].where.reservationId.in,
    ["reservation-1"],
  );
});

// ==========================================
// GROUPE 5 : AUTORISATION DU MONTAGE
// ==========================================

test("toutes les conditions satisfaites", async () => {
  const { run } = createContext();
  const result = await run();

  assert.deepEqual(result, {
    ready: true,
    issues: [],
  });
});

test("plusieurs références correctement réceptionnées", async () => {
  const fixture = createFixture();

  fixture.ordre.partListVersion.partLines.push({
    pieceReferenceId: "roue",
    quantity: 4,
  });

  fixture.stocks.push({
    pieceReferenceId: "roue",
    quantity: 8,
  });

  fixture.reservations.push({
    id: "reservation-2",
    pieceReferenceId: "roue",
    ordreMontageId: "ordre-1",
    quantity: 4,
    releasedQuantity: 0,
    consumedQuantity: 0,
  });

  fixture.handoffs.push({
    reservationId: "reservation-2",
    quantity: 4,
    equipeId: "equipe-1",
    status: "RECUE",
    equipe: {
      ordreMontageId: "ordre-1",
    },
  });

  const { run } = createContext(fixture);
  const result = await run();

  assert.deepEqual(result, {
    ready: true,
    issues: [],
  });
});

test("réservation supérieure au besoin mais intégralement remise", async () => {
  const fixture = createFixture();

  fixture.reservations[0].quantity = 3;
  fixture.handoffs[0].quantity = 3;

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, true);
});

test("besoin satisfait mais réservation non intégralement remise", async () => {
  const fixture = createFixture();

  fixture.reservations[0].quantity = 3;
  fixture.handoffs[0].quantity = 2;

  const { run } = createContext(fixture);
  const result = await run();

  assert.equal(result.ready, false);
  assert.equal(result.reason, "RECEPTION_NON_CONFIRMEE");
});
