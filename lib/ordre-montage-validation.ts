import { z } from "zod";

const orderSchema = z.object({
  commandeId: z.string().trim().min(1),
  numeroChassisId: z.string().trim().min(1),
  partListVersionId: z.string().trim().min(1).optional(),
}).strict();

export const transmitOrdresMontageSchema = z.object({
  orders: z.array(orderSchema).min(1).max(100).superRefine((orders, context) => {
    const chassis = new Set<string>();
    for (const [index, order] of orders.entries()) {
      if (chassis.has(order.numeroChassisId)) {
        context.addIssue({ code: "custom", path: [index, "numeroChassisId"], message: "Châssis présent plusieurs fois" });
      }
      chassis.add(order.numeroChassisId);
    }
  }),
}).strict();

export const cancelOrdreMontageSchema = z.object({
  ordreMontageId : z.string().trim().min(1, "L'indentifiant de l'ordre est requis"),
  cancellationReason : z.string().trim().min(1, "Le motif d'annulation est requis.")
}).strict()

export const replaceOrdreMontageSchema = z.object({
  replacesOrdreMontageId : z.string().trim().min(1, "L'identifiant de l'ordre à remplacer est requis."),
  numeroChassisId : z.string().trim().min(1, "Le numéro de châssis est requis."),
  voitureModelId : z.string().trim().min(1, "Le modèle du véhicule est requis."),
  partListVersionId : z.string().trim().min(1).optional()
}).strict()

export const releaseCancelledOrdreVinSchema = z.object({
  ordreMontageId : z.string().trim().min(1, "L'identifiant de l'ordre est requis."),
  physicalAvailabilityConfirmed: z.literal(true),
}).strict()

export type TransmitOrdresMontageInput = z.infer<typeof transmitOrdresMontageSchema>;

export type CancelOrdreMontageInput = z.infer<typeof cancelOrdreMontageSchema>;

export type ReplaceOrdreMontageInput = z.infer<typeof replaceOrdreMontageSchema>;

export type ReleaseCancelledOrdreVinInput = z.infer<typeof releaseCancelledOrdreVinSchema>;
