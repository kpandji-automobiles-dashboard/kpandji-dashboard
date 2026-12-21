import { z } from "zod";

export const pieceReferenceSchema = z.object({
    partCode : z.string().trim().toUpperCase().min(1).max(100),
    name: z.string().trim().min(1).max(200),
});

export const updatePieceReferenceSchema = pieceReferenceSchema.extend({
    id : z.string().trim().min(1)
})

export const submitPieceReferenceProposalSchema = pieceReferenceSchema.extend({
    sparePartIds : z.array(
        z.string().trim().min(1).max(100)
    ).min(1)
})

export const acceptPieceReferenceProposalSchema = z.object({
    proposalId : z.string().trim().min(1).max(100)
})

export const rejectPieceReferenceProposalSchema = acceptPieceReferenceProposalSchema.extend({
    rejectionReason :  z.string().trim().min(1)
})

export type PieceReferenceInput = z.infer<typeof pieceReferenceSchema>;

export type UpdatePieceReferenceInput = z.infer<typeof updatePieceReferenceSchema>;

export type SubmitPieceReferenceProposalInput = z.infer<typeof submitPieceReferenceProposalSchema>;

export type AcceptPieceReferenceProposalInput = z.infer<typeof acceptPieceReferenceProposalSchema>;

export type RejectPieceReferenceProposalInput = z.infer<typeof rejectPieceReferenceProposalSchema>;