
import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { getMyPieceReferenceProposals } from "@/lib/actions/piece-reference-proposal";
import PropositionsReferencesClient from "./PropositionsReferencesClient";

export const dynamic = "force-dynamic";

export default async function PropositionsReferencesPage() {
  const actor = await getActiveRoleUser([UserRole.MAGASINIER]);

  if (!actor) {
    notFound();
  }

  const result = await getMyPieceReferenceProposals();

  if (!result.success) {
    return (
      <main className="p-6">
        <h1 className="text-2xl font-semibold">
          Mes propositions de référencement
        </h1>

        <p className="mt-4 text-red-600">
          {result.error}
        </p>
      </main>
    );
  }

  const proposals = result.proposals.map((proposal) => ({
    ...proposal,
    createdAt: proposal.createdAt.toISOString(),
    decidedAt: proposal.decidedAt?.toISOString() ?? null,
  }));

  return (
    <PropositionsReferencesClient proposals={proposals} />
  );
}
