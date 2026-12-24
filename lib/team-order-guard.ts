import { Prisma } from "@prisma/client";

export class TeamOrderBlocked extends Error {}

/** Every team mutation and cancellation writes the order row first in a serializable transaction. */
export async function lockTeamOrderForMutation(tx: Prisma.TransactionClient, equipeId: string) {
  const team = await tx.equipe.findUnique({
    where: { id: equipeId },
    select: { ordreMontageId: true, Montage: { select: { ordreMontageId: true } } },
  });
  if (!team) throw new TeamOrderBlocked("Équipe introuvable.");
  const montageOrderId = team.Montage?.ordreMontageId;
  if (team.ordreMontageId && montageOrderId && team.ordreMontageId !== montageOrderId)
    throw new TeamOrderBlocked("Les liens de l'équipe et du montage sont incohérents.");
  const orderId = team.ordreMontageId ?? montageOrderId;
  if (orderId) await lockActiveOrder(tx, orderId);
  return team;
}

export async function lockMontageOrderForMutation(tx: Prisma.TransactionClient, montageId: string) {
  const montage = await tx.montage.findUnique({
    where: { id: montageId }, select: { ordreMontageId: true },
  });
  if (!montage?.ordreMontageId) throw new TeamOrderBlocked("Montage ou ordre introuvable.");
  await lockActiveOrder(tx, montage.ordreMontageId);
}

export async function lockActiveOrder(tx: Prisma.TransactionClient, orderId: string) {
  // The conditional write takes a row lock and forces a concurrent cancellation
  // to conflict. It also works through Prisma's pooled PostgreSQL connection.
  const updated = await tx.ordreMontage.updateMany({
    where: { id: orderId, ordreMontageFlag: { not: "ANNULE" } },
    data: { updatedAt: new Date() },
  });
  if (updated.count !== 1)
    throw new TeamOrderBlocked("Ordre absent ou annulé.");
}
