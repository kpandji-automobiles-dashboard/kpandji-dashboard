import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { getMyModelPartListProposals, getModelPartListProposals } from "@/lib/actions/model-part-list-proposal";
import CompositionProposalsClient from "@/components/CompositionProposalsClient";

export default async function CompositionProposalsPage({ role }: { role: typeof UserRole.CHEFUSINE | typeof UserRole.DEVELOPPEUR }) {
  if (!(await getActiveRoleUser([role]))) notFound();
  const result = role === UserRole.CHEFUSINE ? await getMyModelPartListProposals() : await getModelPartListProposals();
  if (!result.success) return <main className="p-6"><h1 className="text-2xl font-semibold">Propositions de compositions</h1><p role="alert">{result.error}</p></main>;
  const proposals = result.proposals.map((proposal) => ({ ...proposal, createdAt: proposal.createdAt.toISOString(), decidedAt: proposal.decidedAt?.toISOString() ?? null }));
  return <CompositionProposalsClient proposals={proposals} canDecide={role === UserRole.DEVELOPPEUR} />;
}
