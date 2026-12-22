import { ModelPartListProposalOperation } from "@prisma/client";

export type CompositionLine = {
  pieceReferenceId: string;
  quantity: number;
};

export type CompositionChange = {
  pieceReferenceId: string;
  operation: ModelPartListProposalOperation;
  quantity?: number | null;
};

export function applyCompositionChanges(
  baseLines: CompositionLine[],
  changes: CompositionChange[],
) {
  const invalid = (error: string) => ({ success: false as const, error });
  if (!Array.isArray(baseLines) || !Array.isArray(changes) || changes.length === 0) return invalid("Composition invalide.");
  const composition = new Map<string, number>();

  for (const comp of baseLines) {
    if (!comp || typeof comp.pieceReferenceId !== "string" || !comp.pieceReferenceId.trim() ||
        !Number.isSafeInteger(comp.quantity) || comp.quantity <= 0 || composition.has(comp.pieceReferenceId)) return invalid("Composition de base invalide.");
    composition.set(comp.pieceReferenceId, comp.quantity);
  }

  const seen = new Set<string>();
  for (const comp of changes) {
    if (!comp || typeof comp.pieceReferenceId !== "string" || !comp.pieceReferenceId.trim() || seen.has(comp.pieceReferenceId) ||
        !Object.values(ModelPartListProposalOperation).includes(comp.operation) ||
        (comp.operation === ModelPartListProposalOperation.RETRAIT ? comp.quantity !== null : typeof comp.quantity !== "number" || !Number.isSafeInteger(comp.quantity) || comp.quantity <= 0)) return invalid("Modification invalide.");
    seen.add(comp.pieceReferenceId);
    const exists = composition.has(comp.pieceReferenceId);

    if (comp.operation === ModelPartListProposalOperation.AJOUT) {
      if (exists === true) {
        return {
          success: false as const,
          error: "la pièce existes déjà dans la composition",
        };
      } else if (typeof comp.quantity !== "number") {
        return {
          success: false as const,
          error: "la quantité est obligatoire",
        };
      } else {
        composition.set(comp.pieceReferenceId, comp.quantity);
      }
    } else if (comp.operation === ModelPartListProposalOperation.MODIFICATION) {
      const currentQuantity = composition.get(comp.pieceReferenceId);
      if (!exists) {
        return {
          success: false as const,
          error: "La référence n'existe pas",
        };
      } else if (typeof comp.quantity !== "number") {
        return {
          success: false as const,
          error: "la quantité est obligatoire",
        };
      } else if (comp.quantity === currentQuantity) {
        return {
          success: false as const,
          error: "La quantité est la même",
        };
      } else {
        composition.set(comp.pieceReferenceId, comp.quantity);
      }
    } else if (comp.operation === ModelPartListProposalOperation.RETRAIT) {
      if (!exists) {
        return {
          success: false as const,
          error: "La référence n'existe pas",
        };
      } else if (comp.quantity !== null) {
        return {
          success: false as const,
          error: "La quantité doit être nulle pour un retrait",
        };
      }else{
        composition.delete(comp.pieceReferenceId)
      }
    }
  }
  if(composition.size === 0){
    return{
        success : false as const,
        error : "La composition ne peux pas être vide"
    }
  }
  const lines: CompositionLine[] = Array.from(composition, ([pieceReferenceId, quantity]) => ({ pieceReferenceId, quantity }));
  return { success: true as const, lines };
}
