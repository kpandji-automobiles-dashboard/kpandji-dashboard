import { NextRequest, NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";

const schema = z.object({ partListVersionId: z.string().trim().min(1) }).strict();

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!(await getActiveRoleUser([UserRole.CHEFUSINE]))) {
      return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    }
    const { id } = await params;
    if (!id.trim()) return NextResponse.json({ error: "Ordre requis" }, { status: 400 });
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.ordreMontage.findUnique({
        where: { id },
        select: { partListVersionId: true, ordreMontageFlag: true,
          Voiture: { select: { voitureModelId: true } },
          Montage: { select: { etapeMontage: true } },
          pieceReservations: { select: { id: true }, take: 1 },
        },
      });
      if (!order) return { status: 404, error: "Ordre introuvable" };
      if (order.ordreMontageFlag !== "VALIDE" || order.partListVersionId || order.pieceReservations.length ||
          order.Montage.length !== 1 || order.Montage.some(m => m.etapeMontage !== "VALIDE")) {
        return { status: 409, error: "Ordre déjà associé ou montage commencé" };
      }
      const version = await tx.modelPartListVersion.findUnique({
        where: { id: parsed.data.partListVersionId },
        select: { voitureModelId: true },
      });
      if (!version || !order.Voiture.voitureModelId || version.voitureModelId !== order.Voiture.voitureModelId) {
        return { status: 400, error: "Version incompatible avec le véhicule" };
      }
      const updated = await tx.ordreMontage.updateMany({
        where: { id, ordreMontageFlag: "VALIDE", partListVersionId: null, pieceReservations: { none: {} } },
        data: { partListVersionId: parsed.data.partListVersionId, updatedAt: new Date() },
      });
      if (updated.count !== 1) return { status: 409, error: "Ordre modifié entre temps" };
      return { status: 200, success: true, ordreMontageId: id, partListVersionId: parsed.data.partListVersionId };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json(result, { status: result.status });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2002" || error.code === "P2034")) {
      return NextResponse.json({ error: "Modification concurrente" }, { status: 409 });
    }
    console.error("Association de version impossible:", error);
    return NextResponse.json({ error: "Association impossible" }, { status: 500 });
  }
}
