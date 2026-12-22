
"use client";

import { useState } from "react";

type Reference = {
  id: string;
  partCode: string;
  name: string;
};

export default function PieceReferencesTable({
  references,
}: {
  references: Reference[];
}) {
  const [search, setSearch] = useState("");

  const normalizedSearch = search.trim().toLowerCase();

  const filteredReferences = references.filter(
    (reference) =>
      reference.partCode.toLowerCase().includes(normalizedSearch) ||
      reference.name.toLowerCase().includes(normalizedSearch),
  );

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6 text-slate-800">
      <header>
        <h1 className="text-2xl font-semibold">
          Référentiel officiel des pièces
        </h1>

        <p className="mt-1 text-sm text-slate-600">
          Consultez les références validées par le service informatique.
        </p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <input
          type="search"
          aria-label="Rechercher une référence"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Rechercher par code ou nom..."
          className="w-full rounded-md border border-slate-300 px-3 py-2 sm:w-80"
        />

        <p className="mt-3 text-sm text-slate-600">
          {filteredReferences.length} référence(s)
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="p-3">Code</th>
                <th className="p-3">Nom de la pièce</th>
              </tr>
            </thead>

            <tbody>
              {filteredReferences.map((reference) => (
                <tr
                  key={reference.id}
                  className="border-b border-slate-200"
                >
                  <td className="p-3 font-medium">
                    {reference.partCode}
                  </td>

                  <td className="p-3">
                    {reference.name}
                  </td>
                </tr>
              ))}

              {filteredReferences.length === 0 && (
                <tr>
                  <td
                    colSpan={2}
                    className="p-6 text-center text-slate-500"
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
