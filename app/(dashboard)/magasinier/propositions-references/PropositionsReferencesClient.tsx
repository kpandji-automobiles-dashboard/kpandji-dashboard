
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type ProposalStatus =
  | "EN_ATTENTE_VALIDATION"
  | "ACCEPTEE"
  | "REFUSEE";

type Proposal = {
  id: string;
  partCode: string;
  name: string;
  status: ProposalStatus;
  createdAt: string;
  decidedAt: string | null;
  rejectionReason: string | null;
  items: {
    sparePart: {
      id: string;
      partCode: string;
      partName: string;
    };
  }[];
};

const statusLabels: Record<ProposalStatus, string> = {
  EN_ATTENTE_VALIDATION: "En attente",
  ACCEPTEE: "Acceptée",
  REFUSEE: "Refusée",
};

const statusColors: Record<ProposalStatus, string> = {
  EN_ATTENTE_VALIDATION: "bg-amber-100 text-amber-800",
  ACCEPTEE: "bg-green-100 text-green-800",
  REFUSEE: "bg-red-100 text-red-800",
};

export default function PropositionsReferencesClient({
  proposals,
}: {
  proposals: Proposal[];
}) {
  const router = useRouter();

  const [statusFilter, setStatusFilter] = useState<
    ProposalStatus | "ALL"
  >("ALL");

  const [search, setSearch] = useState("");

  const normalizedSearch = search.trim().toLowerCase();

  const filteredProposals = proposals.filter((proposal) => {
    const matchesStatus =
      statusFilter === "ALL" ||
      proposal.status === statusFilter;

    const matchesSearch =
      proposal.partCode.toLowerCase().includes(normalizedSearch) ||
      proposal.name.toLowerCase().includes(normalizedSearch);

    return matchesStatus && matchesSearch;
  });

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6 text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Mes propositions de référencement
          </h1>

          <p className="mt-1 text-sm text-slate-600">
            Suivez les décisions du service informatique.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => router.refresh()}
        >
          Actualiser
        </Button>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {(
          [
            "EN_ATTENTE_VALIDATION",
            "ACCEPTEE",
            "REFUSEE",
          ] as const
        ).map((status) => (
          <div
            key={status}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <p className="text-sm text-slate-600">
              {statusLabels[status]}
            </p>

            <p className="mt-2 text-3xl font-semibold">
              {
                proposals.filter(
                  (proposal) => proposal.status === status,
                ).length
              }
            </p>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            aria-label="Rechercher une proposition"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher par code ou nom..."
            className="min-w-60 flex-1 rounded-md border border-slate-300 px-3 py-2"
          />

          <select
            aria-label="Filtrer par statut"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(
                event.target.value as ProposalStatus | "ALL",
              )
            }
            className="rounded-md border border-slate-300 px-3 py-2"
          >
            <option value="ALL">Tous les statuts</option>

            <option value="EN_ATTENTE_VALIDATION">
              En attente
            </option>

            <option value="ACCEPTEE">Acceptées</option>

            <option value="REFUSEE">Refusées</option>
          </select>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="p-3">Code</th>
                <th className="p-3">Nom proposé</th>
                <th className="p-3">Statut</th>
                <th className="p-3">Soumission</th>
                <th className="p-3">Décision</th>
                <th className="p-3">Motif de refus</th>
                <th className="p-3">Pièces associées</th>
              </tr>
            </thead>

            <tbody>
              {filteredProposals.map((proposal) => (
                <tr
                  key={proposal.id}
                  className="border-b border-slate-200"
                >
                  <td className="p-3 font-medium">
                    {proposal.partCode}
                  </td>

                  <td className="p-3">
                    {proposal.name}
                  </td>

                  <td className="p-3">
                    <span
                      className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${statusColors[proposal.status]}`}
                    >
                      {statusLabels[proposal.status]}
                    </span>
                  </td>

                  <td className="p-3">
                    {new Date(
                      proposal.createdAt,
                    ).toLocaleDateString("fr-FR")}
                  </td>

                  <td className="p-3">
                    {proposal.decidedAt
                      ? new Date(
                          proposal.decidedAt,
                        ).toLocaleDateString("fr-FR")
                      : "—"}
                  </td>

                  <td className="p-3">
                    {proposal.rejectionReason || "—"}
                  </td>

                  <td className="p-3">
                    <details>
                      <summary className="cursor-pointer">
                        {proposal.items.length} enregistrement(s)
                      </summary>

                      <ul className="mt-2 space-y-1">
                        {proposal.items.map(({ sparePart }) => (
                          <li key={sparePart.id}>
                            {sparePart.partCode} · {sparePart.partName}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </td>
                </tr>
              ))}

              {filteredProposals.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="p-8 text-center text-slate-500"
                  >
                    Aucune proposition trouvée.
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
