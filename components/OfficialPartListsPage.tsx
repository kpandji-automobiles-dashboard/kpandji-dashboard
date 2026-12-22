import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import OfficialPartLists from "@/components/OfficialPartLists";
import CompositionProposalForm from "@/app/(dashboard)/chefusine/listes-pieces/CompositionProposalForm";

export default async function OfficialPartListsPage({ role }: { role: typeof UserRole.CHEFUSINE | typeof UserRole.DEVELOPPEUR | typeof UserRole.MAGASINIER }) {
  if (!(await getActiveRoleUser([role]))) notFound();
  try {
    const [models, references, versions] = await Promise.all([
      prisma.voitureModel.findMany({ select: { id: true, model: true }, orderBy: { model: "asc" } }),
      prisma.pieceReference.findMany({ select: { id: true, partCode: true, name: true }, orderBy: { partCode: "asc" } }),
      prisma.modelPartListVersion.findMany({ select: { id: true, voitureModelId: true, version: true, createdAt: true,
        createdBy: { select: { firstName: true, lastName: true } },
        partLines: { select: { id: true, pieceReferenceId: true, quantity: true, pieceReference: { select: { partCode: true, name: true } } } },
      } }),
    ]);
    const viewVersions = versions.map((version) => ({ ...version, createdAt: version.createdAt.toISOString() }));
    return <main className="mx-auto max-w-6xl space-y-6 p-6 text-slate-800"><h1 className="text-2xl font-semibold">Listes de pièces par modèle</h1>
      {role === UserRole.CHEFUSINE && <CompositionProposalForm models={models} references={references} versions={viewVersions} refreshToken={crypto.randomUUID()} />}
      <OfficialPartLists models={models} versions={viewVersions} />
    </main>;
  } catch (error) {
    console.error("OfficialPartListsPage:", error);
    return <main className="p-6"><h1 className="text-2xl font-semibold">Listes de pièces</h1><p>Les compositions officielles sont indisponibles.</p></main>;
  }
}
