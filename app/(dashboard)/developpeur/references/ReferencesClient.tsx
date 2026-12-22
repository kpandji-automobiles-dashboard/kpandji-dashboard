
"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  createPieceReference,
  updatePieceReference,
} from "@/lib/actions/model-part-list";

type Reference = {
  id: string;
  partCode: string;
  name: string;
  used: boolean;
};

export default function ReferencesClient({
  initialReferences,
}: {
  initialReferences: Reference[];
}) {
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [partCode, setPartCode] = useState("");
  const [name, setName] = useState("");
  const [codeLocked, setCodeLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function startEditing(reference: Reference) {
    setEditingId(reference.id);
    setPartCode(reference.partCode);
    setName(reference.name);
    setCodeLocked(reference.used);
    setMessage("");
  }

  function resetForm() {
    setEditingId(null);
    setPartCode("");
    setName("");
    setCodeLocked(false);
  }

  async function submitReference(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    setBusy(true);
    setMessage("");

    try {
      const result = editingId
        ? await updatePieceReference({
            id: editingId,
            partCode,
            name,
          })
        : await createPieceReference({
            partCode,
            name,
          });

      if (!result.success) {
        setMessage(result.error);
        return;
      }

      setMessage(
        editingId
          ? "Référence modifiée avec succès."
          : "Référence créée avec succès.",
      );

      resetForm();
      router.refresh();
    } catch {
      setMessage("Impossible d'enregistrer la référence.");
    } finally {
      setBusy(false);
    }
  }

  const normalizedSearch = search.trim().toLowerCase();

  const filteredReferences = initialReferences.filter(
    (reference) =>
      reference.partCode.toLowerCase().includes(normalizedSearch) ||
      reference.name.toLowerCase().includes(normalizedSearch),
  );

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6 text-slate-800">
      <header>
        <h1 className="text-2xl font-semibold">
          Référentiel des pièces
        </h1>

        <p className="mt-1 text-sm text-slate-600">
          Consultez, créez et modifiez les références officielles.
        </p>
      </header>

      {/* Formulaire de création et de modification */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">
          {editingId
            ? "Modifier une référence"
            : "Nouvelle référence"}
        </h2>

        <form
          onSubmit={submitReference}
          className="mt-4 flex flex-wrap items-end gap-3"
        >
          <label className="grid gap-1 text-sm">
            Code de la pièce

            <input
              name="partCode"
              value={partCode}
              onChange={(event) => setPartCode(event.target.value)}
              required
              maxLength={100}
              disabled={busy || codeLocked}
              placeholder="REF-001"
              className="rounded-md border border-slate-300 px-3 py-2"
            />
          </label>
          {editingId && codeLocked && <p className="text-sm text-slate-600">Code utilisé : seul le nom peut être modifié.</p>}

          <label className="grid min-w-60 flex-1 gap-1 text-sm">
            Nom de la pièce

            <input
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={200}
              disabled={busy}
              placeholder="Filtre à huile"
              className="rounded-md border border-slate-300 px-3 py-2"
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-indigo-700 px-4 py-2 text-white disabled:opacity-50"
          >
            {busy
              ? "Enregistrement..."
              : editingId
                ? "Enregistrer les modifications"
                : "Ajouter la référence"}
          </button>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              disabled={busy}
              className="rounded-md border border-slate-300 px-4 py-2 disabled:opacity-50"
            >
              Annuler
            </button>
          )}
        </form>

        {message && (
          <p role="status" className="mt-3 text-sm">
            {message}
          </p>
        )}
      </section>

      {/* Liste des références officielles */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            Références officielles
          </h2>

          <input
            type="search"
            aria-label="Rechercher une référence"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher par code ou nom..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 sm:w-80"
          />
        </div>

        <p className="mt-3 text-sm text-slate-600">
          {filteredReferences.length} référence(s)
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 font-semibold">
                  Code
                </th>

                <th className="px-4 py-3 font-semibold">
                  Nom de la pièce
                </th>

                <th className="px-4 py-3 font-semibold">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {filteredReferences.map((reference) => (
                <tr
                  key={reference.id}
                  className="border-b border-slate-200"
                >
                  <td className="px-4 py-3 font-medium">
                    {reference.partCode}
                  </td>

                  <td className="px-4 py-3">
                    {reference.name}
                  </td>

                  <td className="px-4 py-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => startEditing(reference)}
                      className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Modifier
                    </button>
                  </td>
                </tr>
              ))}

              {filteredReferences.length === 0 && (
                <tr>
                  <td
                    colSpan={3}
                    className="px-4 py-6 text-center text-slate-500"
                  >
                    Aucune référence trouvée.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
