import { z } from "zod";
import { ModelPartListProposalOperation } from "@prisma/client";


export const modelPartListProposalLineSchema = z.object({
    pieceReferenceId: z.string().trim().min(1),
    operation : z.enum(ModelPartListProposalOperation),
    quantity: z.number().int().positive().nullable(),
}).superRefine((data, ctx) =>{
   if ((data.operation === "RETRAIT" && data.quantity !== null) || (data.operation !== "RETRAIT" && data.quantity === null)){
    ctx.addIssue({
        code:"custom",
        path :  ["quantity"],
        message: "La quantité doit être nulle pour un retrait et strictement positive pour un ajout ou une modification.",
    })
    
   }
})

export const modelPartListProposalTargetSchema = z.object({
    voitureModelId : z.string().trim().min(1),
    baseVersionId: z.string().trim().min(1).nullable(),
    lines : z.array( modelPartListProposalLineSchema).min(1)
}).superRefine((data, ctx)=>{
    const referenceIds = data.lines.map((line) => line.pieceReferenceId)

    const uniqueReferenceIds = new Set(referenceIds);

    if( referenceIds.length !== uniqueReferenceIds.size){
        ctx.addIssue({
            code:"custom",
            path: ["lines"],
            message: "Une même référence ne peut pas apparaître plusieurs fois pour un même modèle."
        })
    }
})

export const submitModelPartListProposalSchema = z.object({
    targets: z.array(modelPartListProposalTargetSchema).min(1),
}).superRefine((data, ctx) => {

    const referenceVoitureModelId = data.targets.map((target => target.voitureModelId))

    const uniqueVoitureModelId = new Set(referenceVoitureModelId);

    if (referenceVoitureModelId.length !== uniqueVoitureModelId.size){
        ctx.addIssue({
            code:"custom",
            path: ["targets"],
            message: "Un même modèle ne peut pas être ciblé plusieurs fois dans une proposition."
        })
    }

})

export const acceptModelPartListProposalSchema = z.object({
    proposalId: z.string().trim().min(1)
})

export const rejectModelPartListProposalSchema = acceptModelPartListProposalSchema.extend({
    proposalId: z.string().trim().min(1),
    rejectionReason: z.string().trim().min(1),
})

export type SubmitModelPartListProposalInput = z.infer<typeof submitModelPartListProposalSchema>;
export type AcceptModelPartListProposalInput = z.infer<typeof acceptModelPartListProposalSchema>;
export type RejectModelPartListProposalInput = z.infer<typeof rejectModelPartListProposalSchema>;
