import {z} from "zod"

export const requestPieceReleaseSchema = z.object({
    reservationId : z.string().trim().min(1),
    quantity : z.number().int().positive(),
    reason : z.string().trim().min(1),
}).strict()

export const executePieceReleaseSchema = z.object({
    releaseRequestId : z.string().trim().min(1),
    physicalAvailabilityConfirmed : z.literal(true),
    unallocatedQuantity: z.number().int().nonnegative(),
    allocations: z.array(z.object({
        allocationId: z.string().trim().min(1),
        quantity: z.number().int().positive(),
    }).strict()).refine((lines) => new Set(lines.map((line) => line.allocationId)).size === lines.length,
      { message: "Allocations en double" }),
}).strict()

const consumptionDeclarationLineSchema = z.object({
    allocationId : z.string().trim().min(1),
    quantity : z.number().int().positive(),
}).strict()

export const declarePieceConsumptionSchema = z.object({
    reservationId : z.string().trim().min(1),
    lines : z.array(consumptionDeclarationLineSchema).min(1).refine(
        (allocations) => 
            new Set(allocations.map(allocation => allocation.allocationId)).size === allocations.length,
        {
            message : "Deux lignes ne peuvent pas avoir la même allocation"
        }
    )
}).strict()

export const validatePieceConsumptionSchema = z.object({
    declarationId : z.string().trim().min(1),
}).strict()

export const cancelPieceConsumptionSchema = z.object({
    declarationId: z.string().trim().min(1),
    reason: z.string().trim().min(1),
}).strict()

export type RequestPieceReleaseInput = z.infer<typeof requestPieceReleaseSchema>

export type ExecutePieceReleaseInput = z.infer<typeof executePieceReleaseSchema>

export type ConsumptionDeclarationLineInput = z.infer<typeof consumptionDeclarationLineSchema>

export type DeclarePieceConsumptionInput = z.infer<typeof declarePieceConsumptionSchema>

export type ValidatePieceConsumptionInput = z.infer<typeof validatePieceConsumptionSchema>
export type CancelPieceConsumptionInput = z.infer<typeof cancelPieceConsumptionSchema>
