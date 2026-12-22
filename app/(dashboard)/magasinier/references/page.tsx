import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import PieceReferencesTable from "@/components/PieceReferenceTable";

export const dynamic = "force-dynamic";

export default async function ReferencesPage() {
  const actor = await getActiveRoleUser([UserRole.MAGASINIER]);

  if (!actor) {
    notFound();
  }

  const references = await prisma.pieceReference.findMany({
    select: {
      id: true,
      partCode: true,
      name: true,
    },
    orderBy: {
      partCode: "asc",
    },
  });

  return <PieceReferencesTable references={references} />;
}
