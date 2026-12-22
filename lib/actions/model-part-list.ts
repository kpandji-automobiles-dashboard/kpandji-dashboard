"use server";

import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  pieceReferenceSchema,
  updatePieceReferenceSchema,
} from "@/lib/piece-reference-validation";
import { getActiveRoleUser } from "@/lib/require-active-role";

type CreateResult =
  | { success: true; versionId: string; version: number }
  | { success: false; error: string };

class ReferenceInUseError extends Error {}

export async function createPieceReference(
  input: unknown,
): Promise<
  | { success: true; reference: { id: string; partCode: string; name: string } }
  | { success: false; error: string }
> {
  try {
    const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);

    if (actor == null) {
      console.error();
      return { success: false, error: "Accès réservé aux développeurs actifs" };
    }

    const parsed = pieceReferenceSchema.safeParse(input);
    if (!parsed.success)
      return { success: false, error: "Code et nom de pièce requis." };

    const reference = await prisma.$transaction(
      async (tx) => {
        const references = await tx.pieceReference.findMany({
          select: { partCode: true },
        });
        if (
          references.some(
            (row) => row.partCode.trim().toUpperCase() === parsed.data.partCode,
          )
        ) {
          return null;
        }
        return tx.pieceReference.create({
          data: { ...parsed.data, createdById: actor.id },
          select: { id: true, partCode: true, name: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (!reference)
      return { success: false, error: "Ce code de pièce existe déjà." };
    return { success: true, reference };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2002" || error.code === "P2034")
    ) {
      return { success: false, error: "Ce code de pièce existe déjà." };
    }
    console.error("createPieceReference:", error);
    return { success: false, error: "Impossible de créer la référence." };
  }
}

export async function updatePieceReference(
  input: unknown,
): Promise<
  | { success: true; reference: { id: string; partCode: string; name: string } }
  | { success: false; error: string }
> {
  try {
    const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);

    if (actor == null) {
      console.error();
      return { success: false, error: "Accès réservé aux développeurs actifs" };
    }

    const parsed = updatePieceReferenceSchema.safeParse(input);
    if (!parsed.success)
      return { success: false, error: "Code et nom de pièce requis." };

    const reference = await prisma.$transaction(
      async (tx) => {
        const current = await tx.pieceReference.findUnique({
          where: { id: parsed.data.id },
          select: {
            partCode: true,
            spareParts: { select: { id: true }, take: 1 },
            partListLines: { select: { id: true }, take: 1 },
            reservations: { select: { id: true }, take: 1 },
            partListProposalLines: { select: { id: true }, take: 1 },
            proposals: { select: { id: true }, take: 1 },
          },
        });
        if (!current) return null;
        const codeChanged =
          current.partCode.trim().toUpperCase() !== parsed.data.partCode;
        if (
          codeChanged &&
          (current.spareParts.length ||
            current.partListLines.length ||
            current.reservations.length ||
            current.partListProposalLines.length ||
            current.proposals.length)
        ) {
          throw new ReferenceInUseError(
            "Ce code est utilisé et ne peut plus être modifié. Le nom reste modifiable.",
          );
        }
        const references = await tx.pieceReference.findMany({
          select: { id: true, partCode: true },
        });
        if (
          references.some(
            (row) =>
              row.id !== parsed.data.id &&
              row.partCode.trim().toUpperCase() === parsed.data.partCode,
          )
        ) {
          return null;
        }
        return tx.pieceReference.update({
          where: { id: parsed.data.id },
          data: {
            partCode: parsed.data.partCode,
            name: parsed.data.name,
            updatedById: actor.id,
          },
          select: { id: true, partCode: true, name: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (!reference)
      return { success: false, error: "Ce code de pièce existe déjà." };
    return { success: true, reference };
  } catch (error) {
    if (error instanceof ReferenceInUseError)
      return { success: false, error: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002" || error.code === "P2034") {
        return { success: false, error: "Ce code de pièce existe déjà." };
      }
      if (error.code === "P2025") {
        return { success: false, error: "Cette référence est introuvable." };
      }
    }

    console.error("updatePieceReference:", error);
    return { success: false, error: "Impossible de modifier la référence." };
  }
}

export async function createModelPartList(
  _input: unknown,
): Promise<CreateResult> {
  return {
    success: false,
    error:
      "Publication directe désactivée. Soumettez une proposition pour validation.",
  };
}
