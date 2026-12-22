"use server";

import { ModelPartListProposalStatus, Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { applyCompositionChanges } from "@/lib/model-part-list-composition";
import {
  submitModelPartListProposalSchema,
  acceptModelPartListProposalSchema,
  rejectModelPartListProposalSchema,
} from "@/lib/model-part-list-proposal-validation";

class ProposalError extends Error {}
const conflict = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code);

const proposalSelect = {
  id: true, status: true, createdAt: true, decidedAt: true, rejectionReason: true,
  submittedBy: { select: { id: true, firstName: true, lastName: true } },
  decidedBy: { select: { id: true, firstName: true, lastName: true } },
  targets: { select: {
    id: true,
    voitureModel: { select: { id: true, model: true } },
    baseVersion: { select: { id: true, version: true } },
    publishedVersion: { select: { id: true, version: true } },
    lines: { select: { operation: true, quantity: true, pieceReference: { select: { id: true, partCode: true, name: true } } } },
  } },
} satisfies Prisma.ModelPartListProposalSelect;

export async function submitModelPartListProposal(input: unknown) {
  try {
    const actor = await getActiveRoleUser([UserRole.CHEFUSINE]);
    if (!actor) return { success: false as const, error: "Accès réservé au chef d'usine actif." };
    const parsed = submitModelPartListProposalSchema.safeParse(input);
    if (!parsed.success) return { success: false as const, error: "Proposition invalide." };
    const targets = parsed.data.targets;
    const modelIds = targets.map((target) => target.voitureModelId);
    const referenceIds = [...new Set(targets.flatMap((target) => target.lines.map((line) => line.pieceReferenceId)))];
    const proposal = await prisma.$transaction(async (tx) => {
      const [models, references] = await Promise.all([
        tx.voitureModel.findMany({ where: { id: { in: modelIds } }, select: { id: true } }),
        tx.pieceReference.findMany({ where: { id: { in: referenceIds } }, select: { id: true } }),
      ]);
      if (models.length !== modelIds.length || references.length !== referenceIds.length) throw new ProposalError("Modèle ou référence introuvable.");
      for (const target of targets) {
        const latest = await tx.modelPartListVersion.findFirst({ where: { voitureModelId: target.voitureModelId }, orderBy: { version: "desc" }, select: { id: true, partLines: { select: { pieceReferenceId: true, quantity: true } } } });
        if ((latest?.id ?? null) !== target.baseVersionId) throw new ProposalError("Une composition a changé. Rechargez la page.");
        const result = applyCompositionChanges(latest?.partLines ?? [], target.lines);
        if (!result.success) throw new ProposalError(result.error);
      }
      return tx.modelPartListProposal.create({
        data: { submittedById: actor.id, status: ModelPartListProposalStatus.EN_ATTENTE_VALIDATION,
          targets: { create: targets.map((target) => ({ voitureModelId: target.voitureModelId, baseVersionId: target.baseVersionId,
            lines: { create: target.lines.map((line) => ({ pieceReferenceId: line.pieceReferenceId, operation: line.operation, quantity: line.quantity })) } })) } },
        select: { id: true },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return { success: true as const, proposalId: proposal.id };
  } catch (error) {
    if (error instanceof ProposalError) return { success: false as const, error: error.message };
    if (conflict(error)) return { success: false as const, error: "Conflit concurrent. Rechargez et réessayez." };
    console.error("submitModelPartListProposal:", error);
    return { success: false as const, error: "Impossible de soumettre la proposition." };
  }
}

export async function getMyModelPartListProposals() {
  try {
    const actor = await getActiveRoleUser([UserRole.CHEFUSINE]);
    if (!actor) return { success: false as const, error: "Accès réservé au chef d'usine actif." };
    const proposals = await prisma.modelPartListProposal.findMany({ where: { submittedById: actor.id }, select: proposalSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
    return { success: true as const, proposals };
  } catch (error) {
    console.error("getMyModelPartListProposals:", error);
    return { success: false as const, error: "Impossible de consulter les propositions." };
  }
}

export async function getModelPartListProposals() {
  try {
    const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);
    if (!actor) return { success: false as const, error: "Accès réservé aux développeurs actifs." };
    const proposals = await prisma.modelPartListProposal.findMany({ select: proposalSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
    return { success: true as const, proposals };
  } catch (error) {
    console.error("getModelPartListProposals:", error);
    return { success: false as const, error: "Impossible de consulter les propositions." };
  }
}

export async function acceptModelPartListProposal(input: unknown) {
  try {
    const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);
    if (!actor) return { success: false as const, error: "Accès réservé aux développeurs actifs." };
    const parsed = acceptModelPartListProposalSchema.safeParse(input);
    if (!parsed.success) return { success: false as const, error: "Identifiant invalide." };
    const published = await prisma.$transaction(async (tx) => {
      const proposal = await tx.modelPartListProposal.findUnique({ where: { id: parsed.data.proposalId }, select: {
        id: true, status: true, decidedAt: true, decidedById: true, targets: { select: { id: true, voitureModelId: true, baseVersionId: true, publishedVersionId: true, lines: { select: { pieceReferenceId: true, operation: true, quantity: true } } } },
      } });
      if (!proposal || proposal.status !== ModelPartListProposalStatus.EN_ATTENTE_VALIDATION || proposal.decidedAt || proposal.decidedById || proposal.targets.length === 0 || proposal.targets.some((target) => target.publishedVersionId)) throw new ProposalError("Proposition déjà traitée ou invalide.");
      const ids = [...new Set(proposal.targets.flatMap((target) => target.lines.map((line) => line.pieceReferenceId)))];
      const references = await tx.pieceReference.findMany({ where: { id: { in: ids } }, select: { id: true } });
      if (references.length !== ids.length) throw new ProposalError("Une référence est introuvable.");
      const versions: { targetId: string; versionId: string; version: number }[] = [];
      for (const target of [...proposal.targets].sort((a, b) => a.voitureModelId.localeCompare(b.voitureModelId))) {
        const latest = await tx.modelPartListVersion.findFirst({ where: { voitureModelId: target.voitureModelId }, orderBy: { version: "desc" }, select: { id: true, version: true, partLines: { select: { pieceReferenceId: true, quantity: true } } } });
        if ((latest?.id ?? null) !== target.baseVersionId) throw new ProposalError("Proposition obsolète : la composition a changé.");
        const result = applyCompositionChanges(latest?.partLines ?? [], target.lines);
        if (!result.success) throw new ProposalError(result.error);
        const created = await tx.modelPartListVersion.create({ data: { voitureModelId: target.voitureModelId, createdById: actor.id, version: (latest?.version ?? 0) + 1,
          partLines: { create: result.lines.map((line) => ({ pieceReferenceId: line.pieceReferenceId, quantity: line.quantity })) } }, select: { id: true, version: true } });
        const linked = await tx.modelPartListProposalTarget.updateMany({ where: { id: target.id, publishedVersionId: null }, data: { publishedVersionId: created.id } });
        if (linked.count !== 1) throw new ProposalError("Publication concurrente.");
        versions.push({ targetId: target.id, versionId: created.id, version: created.version });
      }
      const decided = await tx.modelPartListProposal.updateMany({ where: { id: proposal.id, status: ModelPartListProposalStatus.EN_ATTENTE_VALIDATION, decidedAt: null, decidedById: null }, data: { status: ModelPartListProposalStatus.ACCEPTEE, decidedAt: new Date(), decidedById: actor.id, rejectionReason: null } });
      if (decided.count !== 1) throw new ProposalError("Décision concurrente.");
      return versions;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return { success: true as const, published };
  } catch (error) {
    if (error instanceof ProposalError) return { success: false as const, error: error.message };
    if (conflict(error)) return { success: false as const, error: "Publication concurrente. Rechargez et réessayez." };
    console.error("acceptModelPartListProposal:", error);
    return { success: false as const, error: "Impossible d'accepter la proposition." };
  }
}

export async function rejectModelPartListProposal(input: unknown) {
  try {
    const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);
    if (!actor) return { success: false as const, error: "Accès réservé aux développeurs actifs." };
    const parsed = rejectModelPartListProposalSchema.safeParse(input);
    if (!parsed.success) return { success: false as const, error: "Identifiant ou motif invalide." };
    const changed = await prisma.modelPartListProposal.updateMany({ where: { id: parsed.data.proposalId, status: ModelPartListProposalStatus.EN_ATTENTE_VALIDATION, decidedAt: null, decidedById: null, targets: { none: { publishedVersionId: { not: null } } } }, data: { status: ModelPartListProposalStatus.REFUSEE, rejectionReason: parsed.data.rejectionReason, decidedById: actor.id, decidedAt: new Date() } });
    if (changed.count !== 1) return { success: false as const, error: "Proposition introuvable ou déjà traitée." };
    return { success: true as const, proposalId: parsed.data.proposalId };
  } catch (error) {
    console.error("rejectModelPartListProposal:", error);
    return { success: false as const, error: "Impossible de refuser la proposition." };
  }
}
