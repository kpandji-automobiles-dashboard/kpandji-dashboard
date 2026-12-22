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
    const referenceIds = pieceReferenceId.map((data) => data.lines)

    const uniqueReferenceIds = new Set<String>();

    if( referenceIds !== uniqueReferenceIds){
        ctx.addIssue({
            code:"custom",
            path: ["lines"],
            message: "Ils n'ont pas la même taille"
        })
    }
})

export const submitModelPartListProposalSchema = z.object({
    targets: modelPartListProposalTargetSchema
}).superRefine((data, ctx) => {

    const referencesVoitureModelId = new Set(voitureModelId)

})