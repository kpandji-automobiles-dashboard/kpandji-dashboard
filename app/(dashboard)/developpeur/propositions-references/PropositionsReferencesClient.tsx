
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  acceptPieceReferenceProposal,
  rejectPieceReferenceProposal,
} from "@/lib/actions/piece-reference-proposal";

type ProposalStatus =
  | "EN_ATTENTE_VALIDATION"
  | "ACCEPTEE"
  | "REFUSEE";

type Person = {
  id: string;
  firstName: string;
  lastName: string;
};

type Proposal = {
  id: string;
  partCode: string;
  name: string;
  status: ProposalStatus;
  createdAt: string;
  decidedAt: string | null;
  rejectionReason: string | null;
  submittedBy: Person;
  decidedBy: Person | null;
  items: {
    sparePart: {
      id: string;
      partCode: string;
      partName: string;
    };
  }[];
  pieceReference: {
    id: string;
    partCode: string;
    name: string;
  } | null;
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

  const [search, setSearch] = useState("");

  const [statusFilter, setStatusFilter] = useState<
    ProposalStatus | "ALL"
  >("EN_ATTENTE_VALIDATION");

  const [busyId, setBusyId] = useState<string | null>(null);

  const [rejectingId, setRejectingId] =
    useState<string | null>(null);

  const [rejectionReason, setRejectionReason] = useState("");

  const [processedIds, setProcessedIds] = useState<string[]>([]);

  async function handleAccept(proposalId: string) {
    if (busyId || processedIds.includes(proposalId)) return;

    setBusyId(proposalId);

    try {
      const result = await acceptPieceReferenceProposal({
        proposalId,
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setProcessedIds((current) => [...current, proposalId]);

      toast.success("Proposition acceptée.");

      router.refresh();
    } catch {
      toast.error("Impossible d'accepter la proposition.");
    } finally {
      setBusyId(null);
    }
  }

  function startRejecting(proposalId: string) {
    setRejectingId(proposalId);
    setRejectionReason("");
  }

  function cancelRejecting() {
    setRejectingId(null);
    setRejectionReason("");
  }

  async function handleReject(proposalId: string) {
    if (
      busyId ||
      !rejectionReason.trim() ||
      processedIds.includes(proposalId)
    ) {
      return;
    }

    setBusyId(proposalId);

    try {
      const result = await rejectPieceReferenceProposal({
        proposalId,
        rejectionReason,
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setProcessedIds((current) => [...current, proposalId]);

      toast.success("Proposition refusée.");

      cancelRejecting();

      router.refresh();
    } catch {
      toast.error("Impossible de refuser la proposition.");
    } finally {
      setBusyId(null);
    }
  }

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
    <main className="mx-auto max-w-6xl space-y-6 p-6 text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Propositions de référencement
          </h1>

          <p className="mt-1 text-sm text-slate-600">
            Consultez et traitez les propositions des magasiniers.
          </p>
        </div>

        <Button
          variant="outline"
          disabled={busyId !== null}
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

      <section className="flex flex-wrap gap-3">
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
      </section>

      <section className="space-y-4">
        {filteredProposals.map((proposal) => {
          const isPending =
            proposal.status === "EN_ATTENTE_VALIDATION";

          const isProcessed = processedIds.includes(proposal.id);

          return (
            <article
              key={proposal.id}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">
                  {proposal.partCode} — {proposal.name}
                </h2>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${statusColors[proposal.status]}`}
                >
                  {statusLabels[proposal.status]}
                </span>
              </div>

              <div className="space-y-1 text-sm text-slate-600">
                <p>
                  Soumis par : {proposal.submittedBy.firstName}{" "}
                  {proposal.submittedBy.lastName}
                </p>

                <p>
                  Date de soumission :{" "}
                  {new Date(proposal.createdAt).toLocaleString(
                    "fr-FR",
                  )}
                </p>

                {proposal.decidedBy && (
                  <p>
                    Traité par : {proposal.decidedBy.firstName}{" "}
                    {proposal.decidedBy.lastName}
                  </p>
                )}

                {proposal.decidedAt && (
                  <p>
                    Date de décision :{" "}
                    {new Date(proposal.decidedAt).toLocaleString(
                      "fr-FR",
                    )}
                  </p>
                )}
              </div>

              <details className="rounded-lg bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  Pièces associées : {proposal.items.length}
                </summary>

                <ul className="mt-3 space-y-2 text-sm">
                  {proposal.items.map(({ sparePart }) => (
                    <li key={sparePart.id}>
                      {sparePart.partCode} — {sparePart.partName}
                    </li>
                  ))}
                </ul>
              </details>

              {proposal.pieceReference && (
                <p className="text-sm text-green-700">
                  Référence officielle :{" "}
                  {proposal.pieceReference.partCode} —{" "}
                  {proposal.pieceReference.name}
                </p>
              )}

              {proposal.rejectionReason && (
                <div className="rounded-md bg-red-50 p-3 text-sm text-red-800">
                  Motif du refus : {proposal.rejectionReason}
                </div>
              )}

              {isPending && isProcessed && (
                <p className="text-sm text-slate-500">
                  Décision enregistrée. Actualisation en cours...
                </p>
              )}

              {isPending && !isProcessed && (
                <div className="border-t border-slate-200 pt-4">
                  {rejectingId === proposal.id ? (
                    <div className="space-y-3">
                      <label className="grid gap-1 text-sm font-medium">
                        Motif du refus

                        <textarea
                          value={rejectionReason}
                          onChange={(event) =>
                            setRejectionReason(event.target.value)
                          }
                          disabled={busyId !== null}
                          rows={3}
                          required
                          placeholder="Indiquer la raison du refus..."
                          className="rounded-md border border-slate-300 p-3"
                        />
                      </label>

                      <div className="flex flex-wrap gap-3">
                        <Button
                          variant="destructive"
                          disabled={
                            busyId !== null ||
                            !rejectionReason.trim()
                          }
                          onClick={() => handleReject(proposal.id)}
                        >
                          Confirmer le refus
                        </Button>

                        <Button
                          variant="outline"
                          disabled={busyId !== null}
                          onClick={cancelRejecting}
                        >
                          Annuler
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      <Button
                        disabled={
                          busyId !== null ||
                          rejectingId !== null
                        }
                        onClick={() => handleAccept(proposal.id)}
                        className="bg-green-700 hover:bg-green-800"
                      >
                        Accepter
                      </Button>

                      <Button
                        variant="destructive"
                        disabled={
                          busyId !== null ||
                          rejectingId !== null
                        }
                        onClick={() => startRejecting(proposal.id)}
                      >
                        Refuser
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}

        {filteredProposals.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
            Aucune proposition trouvée.
          </p>
        )}
      </section>
    </main>
  );
}
