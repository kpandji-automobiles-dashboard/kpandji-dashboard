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

export type TransmitOrdresMontageInput = z.infer<typeof transmitOrdresMontageSchema>;
