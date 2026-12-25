import { auth } from "@clerk/nextjs/server";
import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import ReceptionsClient from "./ReceptionsClient";

export const dynamic = "force-dynamic";

export default async function ReceptionsPage() {
  const { userId } = await auth();
  if (!userId) notFound();
  const actor = await prisma.user.findUnique({
    where: { clerkId: userId },
    select: { id: true, role: true, isActive: true },
  });
  if (!actor?.isActive || actor.role !== UserRole.CHEFEQUIPE) notFound();
  try {
    const rows = await prisma.pieceHandoff.findMany({
      where: { equipe: { chefUserId: actor.id } },
      select: {
        id: true,
        quantity: true,
        status: true,
        deliveredAt: true,
        equipe: { select: { nomEquipe: true } },
        reservation: {
          select: {
            ordreMontageId: true,
            pieceReference: { select: { partCode: true, name: true } },
            ordreMontage: {
              select: { NumeroChassis: { select: { chassisNumber: true } } },
            },
          },
        },
      },
      orderBy: { deliveredAt: "desc" },
    });
    return (
      <ReceptionsClient
        rows={rows.map((row) => ({
          id: row.id,
          quantity: row.quantity,
          status: row.status,
          team: row.equipe.nomEquipe,
          code: row.reservation.pieceReference.partCode,
          name: row.reservation.pieceReference.name,
          chassis: row.reservation.ordreMontage.NumeroChassis.chassisNumber,
          orderId: row.reservation.ordreMontageId,
        }))}
      />
    );
  } catch (error) {
    console.error("ReceptionsPage:", error);
    return (
      <p className="p-6">
        Réceptions indisponibles : vérifiez la migration des nouvelles tables.
      </p>
    );
  }
}
