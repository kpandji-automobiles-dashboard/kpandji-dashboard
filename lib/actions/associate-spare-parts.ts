"use server";

import { PieceReferenceProposalStatus, Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { z } from "zod";

const inputSchema = z.object({
  pieceReferenceId: z.string().trim().min(1),
  sparePartIds: z.array(z.string().trim().min(1)).min(1),
});

const normalize = (code: string) => code.trim().toUpperCase();

class AssociationError extends Error {}

export async function getReferenceAssociationContext() {
  try {
    if (!(await getActiveRoleUser([UserRole.MAGASINIER]))) {
      return {
        success: false as const,
        error: "Accès réservé au magasinier actif.",
      };
    }
    const [references, proposals] = await Promise.all([
      prisma.pieceReference.findMany({
        select: { id: true, partCode: true, name: true },
      }),
      prisma.pieceReferenceProposal.findMany({
        where: { status: PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION },
        select: { partCode: true },
      }),
    ]);
    return {
      success: true as const,
      references,
      pendingCodes: proposals.map((proposal) => normalize(proposal.partCode)),
    };
  } catch (error) {
    console.error("getReferenceAssociationContext:", error);
    return {
      success: false as const,
      error: "Statut des références indisponible.",
    };
  }
}

export async function associateSparePartsToExistingReference(input: unknown) {
  try {
    if (!(await getActiveRoleUser([UserRole.MAGASINIER]))) {
      return {
        success: false as const,
        error: "Accès réservé au magasinier actif.",
      };
    }
    const parsed = inputSchema.safeParse(input);
    if (
      !parsed.success ||
      new Set(parsed.data.sparePartIds).size !== parsed.data.sparePartIds.length
    ) {
      return {
        success: false as const,
        error: "Référence ou liste de pièces invalide.",
      };
    }
    const { pieceReferenceId, sparePartIds } = parsed.data;
    const result = await prisma.$transaction(
      async (tx) => {
        const reference = await tx.pieceReference.findUnique({
          where: { id: pieceReferenceId },
          select: { id: true, partCode: true },
        });
        if (!reference)
          throw new AssociationError("Référence officielle introuvable.");
        const code = normalize(reference.partCode);
        const [references, pending, parts] = await Promise.all([
          tx.pieceReference.findMany({ select: { id: true, partCode: true } }),
          tx.pieceReferenceProposal.findMany({
            where: {
              status: PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION,
            },
            select: { partCode: true },
          }),
          tx.sparePart.findMany({
            where: { id: { in: sparePartIds } },
            select: {
              id: true,
              partCode: true,
              pieceReferenceId: true,
              etapeSparePart: true,
              subcaseId: true,
              verificationConteneurId: true,
              Commande: { select: { conteneurId: true } },
              referenceProposalItems: {
                where: {
                  proposal: {
                    status: PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION,
                  },
                },
                select: { proposalId: true },
                take: 1,
              },
            },
          }),
        ]);
        if (
          references.filter((item) => normalize(item.partCode) === code)
            .length !== 1
        ) {
          throw new AssociationError(
            "Plusieurs références officielles correspondent à ce code.",
          );
        }
        if (pending.some((item) => normalize(item.partCode) === code)) {
          throw new AssociationError(
            "Une proposition pour ce code attend une décision.",
          );
        }
        if (parts.length !== sparePartIds.length)
          throw new AssociationError("Une pièce physique est introuvable.");
        for (const part of parts) {
          if (part.pieceReferenceId)
            throw new AssociationError("Une pièce est déjà associée.");
          if (normalize(part.partCode) !== code)
            throw new AssociationError(
              "Le code d'une pièce ne correspond pas à la référence.",
            );
          if (part.referenceProposalItems.length)
            throw new AssociationError(
              "Une pièce figure dans une proposition en attente.",
            );
          const fromContainer = Boolean(
            part.subcaseId ||
            part.verificationConteneurId ||
            part.Commande?.conteneurId,
          );
          if (!fromContainer && part.etapeSparePart !== "RANGE") {
            throw new AssociationError(
              "La pièce ne provient pas d'un conteneur et n'est pas rangée.",
            );
          }
        }
        const updated = await tx.sparePart.updateMany({
          where: { id: { in: sparePartIds }, pieceReferenceId: null },
          data: { pieceReferenceId },
        });
        if (updated.count !== sparePartIds.length)
          throw new AssociationError(
            "Les pièces ont été modifiées entre-temps.",
          );
        return updated.count;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return { success: true as const, associatedCount: result };
  } catch (error) {
    if (error instanceof AssociationError)
      return { success: false as const, error: error.message };
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2002", "P2034"].includes(error.code)
    ) {
      return {
        success: false as const,
        error: "Association concurrente. Rechargez et réessayez.",
      };
    }
    console.error("associateSparePartsToExistingReference:", error);
    return {
      success: false as const,
      error: "Impossible d'associer les pièces.",
    };
  }
}
