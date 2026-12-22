
import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import ReferencesClient from "./ReferencesClient";

export const dynamic = "force-dynamic";

export default async function ReferencesPage() {
  const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);

  if (!actor) {
    notFound();
  }

  const references = await prisma.pieceReference.findMany({
    select: {
      id: true,
      partCode: true,
      name: true,
      _count: { select: {
        spareParts: true, partListLines: true, reservations: true,
        partListProposalLines: true, proposals: true,
      } },
    },
    orderBy: {
      partCode: "asc",
    },
  });

  return <ReferencesClient initialReferences={references.map(({ _count, ...reference }) => ({
    ...reference,
    used: Object.values(_count).some((count) => count > 0),
  }))} />;
}
