"use server";

import { Prisma, PieceReferenceProposalStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  acceptPieceReferenceProposalSchema,
  rejectPieceReferenceProposalSchema,
  submitPieceReferenceProposalSchema,
} from "@/lib/piece-reference-validation";
import { getActiveRoleUser } from "@/lib/require-active-role";

type SubmitResult =
  | { success: true; proposalId: string }
  | { success: false; error: string };

type AcceptResult =
  | { success: true; proposalId: string; pieceReferenceId: string }
  | { success: false; error: string };

type RejectResult =
  | { success: true; proposalId: string }
  | { success: false; error: string };

const proposalSelect = {
  id: true,
  partCode: true,
  name: true,
  status: true,
  createdAt: true,
  decidedAt: true,
  rejectionReason: true,
  submittedBy: {
    select: { id: true, firstName: true, lastName: true },
  },
  decidedBy: {
    select: { id: true, firstName: true, lastName: true },
  },
  items: {
    select: {
      sparePart: {
        select: { id: true, partCode: true, partName: true },
      },
    },
  },
  pieceReference: {
    select: { id: true, partCode: true, name: true },
  },
} satisfies Prisma.PieceReferenceProposalSelect;

type PieceReferenceProposalDetails = Prisma.PieceReferenceProposalGetPayload<{
  select: typeof proposalSelect;
}>;

type GetProposalsResult =
  | { success: true; proposals: PieceReferenceProposalDetails[] }
  | { success: false; error: string };

class ProposalError extends Error {}

export async function submitPieceReferenceProposal(
  input: unknown,
): Promise<SubmitResult> {
  try {
    const actor = await getActiveRoleUser([UserRole.MAGASINIER]);
    if (!actor) {
      return { success: false, error: "Accès réservé aux magasiniers actifs." };
    }

    const parsed = submitPieceReferenceProposalSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Code, nom ou pièces physiques invalides.",
      };
    }

    const { partCode, name, sparePartIds } = parsed.data;
    if (new Set(sparePartIds).size !== sparePartIds.length) {
      return {
        success: false,
        error: "Une pièce physique est sélectionnée plusieurs fois.",
      };
    }

    const proposalId = await prisma.$transaction(
      async (tx) => {
        const [parts, officialReferences, pendingProposals] = await Promise.all(
          [
            tx.sparePart.findMany({
              where: { id: { in: sparePartIds } },
              select: {
                id: true,
                partCode: true,
                pieceReferenceId: true,
                subcaseId: true,
                verificationConteneurId: true,
                Commande: { select: { conteneurId: true } },
                referenceProposalItems: {
                  where: {
                    proposal: {
                      status:
                        PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION,
                    },
                  },
                  select: { proposalId: true },
                },
              },
            }),
            tx.pieceReference.findMany({ select: { partCode: true } }),
            tx.pieceReferenceProposal.findMany({
              where: {
                status: PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION,
              },
              select: { partCode: true },
            }),
          ],
        );

        if (parts.length !== sparePartIds.length) {
          throw new ProposalError(
            "Au moins une pièce physique est introuvable.",
          );
        }
        if (
          parts.some(
            (part) =>
              !part.subcaseId &&
              !part.verificationConteneurId &&
              !part.Commande?.conteneurId,
          )
        ) {
          throw new ProposalError(
            "Les pièces doivent provenir de l'audit d'un conteneur.",
          );
        }
        if (parts.some((part) => part.pieceReferenceId !== null)) {
          throw new ProposalError(
            "Une pièce possède déjà une référence officielle.",
          );
        }
        if (
          parts.some((part) => part.partCode.trim().toUpperCase() !== partCode)
        ) {
          throw new ProposalError(
            "Le code d'une pièce ne correspond pas au code proposé.",
          );
        }
        if (
          officialReferences.some(
            (reference) => reference.partCode.trim().toUpperCase() === partCode,
          )
        ) {
          throw new ProposalError(
            "Ce code existe déjà dans le référentiel officiel.",
          );
        }
        if (
          pendingProposals.some(
            (proposal) => proposal.partCode.trim().toUpperCase() === partCode,
          )
        ) {
          throw new ProposalError(
            "Une proposition pour ce code attend déjà une décision.",
          );
        }
        if (parts.some((part) => part.referenceProposalItems.length > 0)) {
          throw new ProposalError(
            "Une pièce figure déjà dans une proposition en attente.",
          );
        }

        const proposal = await tx.pieceReferenceProposal.create({
          data: {
            partCode,
            name,
            status: PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION,
            submittedById: actor.id,
            items: {
              create: sparePartIds.map((sparePartId) => ({ sparePartId })),
            },
          },
          select: { id: true },
        });
        return proposal.id;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return { success: true, proposalId };
  } catch (error) {
    if (error instanceof ProposalError) {
      return { success: false, error: error.message };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2034" || error.code === "P2002") {
        return {
          success: false,
          error: "Conflit avec une autre proposition. Rechargez et réessayez.",
        };
      }
    }
    console.error("submitPieceReferenceProposal:", error);
    return { success: false, error: "Impossible d'envoyer la proposition." };
  }
}

export async function getMyPieceReferenceProposals(): Promise<GetProposalsResult> {
  try {
    const actor = await getActiveRoleUser([UserRole.MAGASINIER]);
    if (!actor) {
      return { success: false, error: "Accès réservé aux magasiniers actifs." };
    }

    const proposals = await prisma.pieceReferenceProposal.findMany({
      where: { submittedById: actor.id },
      select: proposalSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return { success: true, proposals };
  } catch (error) {
    console.error("getMyPieceReferenceProposals:", error);
    return {
      success: false,
      error: "Impossible de consulter les propositions.",
    };
  }
}

export async function getPieceReferenceProposals(): Promise<GetProposalsResult> {
  try {
    const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);
    if (!actor) {
      return {
        success: false,
        error: "Accès réservé aux développeurs actifs.",
      };
    }

    const proposals = await prisma.pieceReferenceProposal.findMany({
      select: proposalSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return { success: true, proposals };
  } catch (error) {
    console.error("getPieceReferenceProposals:", error);
    return {
      success: false,
      error: "Impossible de consulter les propositions.",
    };
  }
}

export async function acceptPieceReferenceProposal(
  input: unknown,
): Promise<AcceptResult> {
  try {
    const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);
    if (!actor) {
      return {
        success: false,
        error: "Accès réservé aux développeurs actifs.",
      };
    }

    const parsed = acceptPieceReferenceProposalSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Identifiant de proposition invalide.",
      };
    }
    const { proposalId } = parsed.data;

    const result = await prisma.$transaction(
      async (tx) => {
        const proposal = await tx.pieceReferenceProposal.findUnique({
          where: {
            id: proposalId,
          },
          select: {
            id: true,
            partCode: true,
            name: true,
            status: true,
            pieceReferenceId: true,
            items: {
              select: {
                sparePart: {
                  select: {
                    id: true,
                    partCode: true,
                    pieceReferenceId: true,
                  },
                },
              },
            },
          },
        });

        // 1. Vérifier que la proposition existe
        if (!proposal) {
          throw new ProposalError("Proposition introuvable.");
        }

        // 2. Vérifier son statut
        if (
          proposal.status !== PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION
        ) {
          throw new ProposalError(
            "Cette proposition ne peut plus être acceptée.",
          );
        }

        // 3. Vérifier l'absence de référence associée
        if (proposal.pieceReferenceId !== null) {
          throw new ProposalError(
            "Cette proposition est déjà liée à une référence officielle.",
          );
        }

        // 4. Vérifier la présence de pièces physiques
        if (proposal.items.length === 0) {
          throw new ProposalError(
            "Cette proposition ne contient aucune pièce physique.",
          );
        }

        // 5. Vérifier qu'aucune pièce n'est déjà référencée
        if (
          proposal.items.some(
            (item) => item.sparePart.pieceReferenceId !== null,
          )
        ) {
          throw new ProposalError(
            "Une pièce possède déjà une référence officielle.",
          );
        }

        // 6. Vérifier la correspondance des codes
        if (
          proposal.items.some(
            (item) =>
              item.sparePart.partCode.trim().toUpperCase() !==
              proposal.partCode,
          )
        ) {
          throw new ProposalError(
            "Le code d'une pièce ne correspond pas au code proposé.",
          );
        }

        // 7. Vérifier l'absence de référence officielle identique
        const officialReferences = await tx.pieceReference.findMany({
          select: {
            partCode: true,
          },
        });

        if (
          officialReferences.some(
            (reference) =>
              reference.partCode.trim().toUpperCase() === proposal.partCode,
          )
        ) {
          throw new ProposalError(
            "Ce code existe déjà dans le référentiel officiel.",
          );
        }

        const createPieceReference = await tx.pieceReference.create({
          data: {
            partCode: proposal.partCode,
            name: proposal.name,
            createdById: actor.id,
          },
          select: {
            id: true,
          },
        });

        const sparePartIds = proposal.items.map((item) => item.sparePart.id);

        //where détermine les employés à modifier, tandis que data détermine la modification à effectuer.

        const updatedReference = await tx.sparePart.updateMany({
          where: {
            id: {
              in: sparePartIds,
            },
            pieceReferenceId: null,
          },
          data: {
            pieceReferenceId: createPieceReference.id,
          },
        });

        if (updatedReference.count !== sparePartIds.length) {
          throw new ProposalError(
            "Impossible d'associer toutes les pièces physiques.",
          );
        }

        const updatedProposal = await tx.pieceReferenceProposal.updateMany({
          where: {
            id: proposalId,

            status: PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION,
            pieceReferenceId: null,
          },
          data: {
            status: PieceReferenceProposalStatus.ACCEPTEE,
            pieceReferenceId: createPieceReference.id,
            decidedById: actor.id,
            decidedAt: new Date(),
            rejectionReason: null,
          },
        });

        if (updatedProposal.count !== 1) {
          throw new ProposalError("Impossible d'accepter les propositions");
        }

        return {
          proposalId: proposal.id,
          pieceReferenceId: createPieceReference.id,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );

    return {
      success: true,
      ...result,
    };
  } catch (error) {
    if (error instanceof ProposalError) {
      return {
        success: false,
        error: error.message,
      };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2034" || error.code === "P2002") {
        return {
          success: false,
          error: "Conflit détecté. Rechargez et réessayez.",
        };
      }
    }
    console.error("acceptPieceReferenceProposal:", error);
    return { success: false, error: "Impossible d'accepter  la proposition." };
  }
}

export async function rejectPieceReferenceProposal(
  input: unknown,
): Promise<RejectResult> {
  try {
    const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);
    if (!actor) {
      return {
        success: false,
        error: "Accès réservé aux développeurs actifs.",
      };
    }

    const parsed = rejectPieceReferenceProposalSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Identifiant de proposition ou motif de refus invalide.",
      };
    }
    const { proposalId, rejectionReason } = parsed.data;

    const updatedProposal = await prisma.pieceReferenceProposal.updateMany({
      where: {
        id: proposalId,
        status: PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION,
        pieceReferenceId: null,
      },
      data: {
        status: PieceReferenceProposalStatus.REFUSEE,
        decidedById: actor.id,
        decidedAt: new Date(),
        rejectionReason: rejectionReason,
      },
    });

    if (updatedProposal.count !== 1) {
      return {
        success: false,
        error: "Impossible de refuser la proposition.",
      };
    }

    return {
      success: true,
      proposalId,
    };
  } catch (error) {
    console.error("rejectPieceReferenceProposal:", error);

    return {
      success: false,
      error: "Impossible de refuser la proposition.",
    };
  }
}

export async function getPendingPieceReferenceCodes() {
  try {
    const actor = await getActiveRoleUser([UserRole.MAGASINIER]);

    if (!actor) {
      return {
        success: false as const,
        error: "Accès réservé aux magasiniers actifs.",
      };
    }

    const proposals = await prisma.pieceReferenceProposal.findMany({
      where: {
        status: PieceReferenceProposalStatus.EN_ATTENTE_VALIDATION,
      },
      select: {
        partCode: true,
      },
    });

    return {
      success: true as const,
      codes: proposals.map((proposal) =>
        proposal.partCode.trim().toUpperCase(),
      ),
    };
  } catch (error) {
    console.error("getPendingPieceReferenceCodes:", error);

    return {
      success: false as const,
      error: "Impossible de récupérer les codes en attente.",
    };
  }
}
