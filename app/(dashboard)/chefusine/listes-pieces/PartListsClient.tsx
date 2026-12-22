
"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createModelPartList } from "@/lib/actions/model-part-list";

type Model = {
  id: string;
  model: string;
};

type Reference = {
  id: string;
  partCode: string;
  name: string;
};

type Version = {
  id: string;
  voitureModelId: string;
  version: number;
  createdAt: string;
  createdBy: {
    firstName: string;
    lastName: string;
  };
  partLines: {
    id: string;
    quantity: number;
    pieceReference: {
      partCode: string;
      name: string;
    };
  }[];
};

type DraftLine = {
  key: number;
  pieceReferenceId: string;
  quantity: string;
};

export default function PartListsClient({
  models,
  initialReferences,
  versions,
}: {
  models: Model[];
  initialReferences: Reference[];
  versions: Version[];
}) {
  const router = useRouter();

  const references = initialReferences;

  const [modelId, setModelId] = useState(models[0]?.id ?? "");

  const [lines, setLines] = useState<DraftLine[]>([
    {
      key: 0,
      pieceReferenceId: "",
      quantity: "1",
    },
  ]);

  const [nextKey, setNextKey] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function updateLine(key: number, patch: Partial<DraftLine>) {
    setLines((current) =>
      current.map((line) =>
        line.key === key ? { ...line, ...patch } : line,
      ),
    );
  }

  async function submitList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");

    try {
      const result = await createModelPartList({
        voitureModelId: modelId,
        lines: lines.map(({ pieceReferenceId, quantity }) => ({
          pieceReferenceId,
          quantity: Number(quantity),
        })),
      });

      if (!result.success) {
        return setMessage(result.error);
      }

      setMessage(`Version ${result.version} créée.`);

      setLines([
        {
          key: nextKey,
          pieceReferenceId: "",
          quantity: "1",
        },
      ]);

      setNextKey((key) => key + 1);

      router.refresh();
    } catch {
      setMessage("Impossible de créer la liste de pièces.");
    } finally {
      setBusy(false);
    }
  }

  const selectedVersions = versions
    .filter((version) => version.voitureModelId === modelId)
    .sort((a, b) => b.version - a.version);

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6 text-slate-800">
      <header>
        <h1 className="text-2xl font-semibold">
          Listes de pièces par modèle
        </h1>

        <p className="mt-1 text-sm text-slate-600">
          Chaque enregistrement crée une nouvelle version.
          Les anciennes restent consultables.
        </p>
      </header>

      {/* Création d'une nouvelle version */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">
          Nouvelle version
        </h2>

        <form onSubmit={submitList} className="mt-4 space-y-4">
          <label className="grid max-w-md gap-1 text-sm">
            Modèle de véhicule

            <select
              value={modelId}
              onChange={(event) => setModelId(event.target.value)}
              required
              className="rounded-md border border-slate-300 px-3 py-2"
            >
              {models.length === 0 && (
                <option value="">
                  Aucun modèle disponible
                </option>
              )}

              {models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.model}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-3">
            {lines.map((line, index) => (
              <div
                key={line.key}
                className="flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3"
              >
                <label className="grid min-w-60 flex-1 gap-1 text-sm">
                  Pièce {index + 1}

                  <select
                    value={line.pieceReferenceId}
                    onChange={(event) =>
                      updateLine(line.key, {
                        pieceReferenceId: event.target.value,
                      })
                    }
                    required
                    className="rounded-md border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="">
                      Choisir une pièce
                    </option>

                    {references.map((reference) => (
                      <option
                        key={reference.id}
                        value={reference.id}
                      >
                        {reference.partCode} · {reference.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1 text-sm">
                  Quantité

                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={line.quantity}
                    onChange={(event) =>
                      updateLine(line.key, {
                        quantity: event.target.value,
                      })
                    }
                    className="w-24 rounded-md border border-slate-300 px-3 py-2"
                  />
                </label>

                <button
                  type="button"
                  disabled={lines.length === 1}
                  onClick={() =>
                    setLines((current) =>
                      current.filter((item) => item.key !== line.key),
                    )
                  }
                  className="rounded-md border border-slate-300 px-3 py-2 disabled:opacity-40"
                >
                  Retirer
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                setLines((current) => [
                  ...current,
                  {
                    key: nextKey,
                    pieceReferenceId: "",
                    quantity: "1",
                  },
                ]);

                setNextKey((key) => key + 1);
              }}
              className="rounded-md border border-slate-300 px-4 py-2"
            >
              Ajouter une ligne
            </button>

            <button
              type="submit"
              disabled={
                busy ||
                !modelId ||
                references.length === 0
              }
              className="rounded-md bg-indigo-700 px-4 py-2 text-white disabled:opacity-50"
            >
              Enregistrer une version
            </button>
          </div>

          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
        </form>
      </section>

      {/* Historique des versions */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">
          Historique du modèle sélectionné
        </h2>

        {selectedVersions.length === 0 && (
          <p className="mt-3 text-sm text-slate-600">
            Aucune version enregistrée pour ce modèle.
          </p>
        )}

        <div className="mt-3 space-y-3">
          {selectedVersions.map((version) => (
            <details
              key={version.id}
              className="rounded-lg border border-slate-200 p-3"
            >
              <summary className="cursor-pointer font-medium">
                Version {version.version} ·{" "}
                {new Date(version.createdAt).toLocaleDateString(
                  "fr-FR",
                )}{" "}
                · {version.createdBy.firstName}{" "}
                {version.createdBy.lastName} ·{" "}
                {version.partLines.length} pièce(s)
              </summary>

              <ul className="mt-3 space-y-1 pl-5 text-sm">
                {version.partLines.map((line) => (
                  <li key={line.id} className="list-disc">
                    {line.pieceReference.partCode} ·{" "}
                    {line.pieceReference.name} : {line.quantity}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}
