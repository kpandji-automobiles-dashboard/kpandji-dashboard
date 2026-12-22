"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { allocateReservedPieces } from "@/lib/actions/piece-allocation";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { UserRole } from "@prisma/client";

export async function getAllStockDisponible() {
  try {
    const stock = await prisma.stockDisponible.findMany({
      include: {
        VoitureModel: {
          select: {
            id: true,
            model: true,
            description: true,
            image: true,
            fiche_technique: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // Remap for frontend compatibility
    const serializedStock = (stock as unknown[]).map((s: unknown) => {
      const item = s as Record<string, unknown> & {
        createdAt: Date;
        updatedAt: Date;
        acquisitionDate: Date;
        VoitureModel?: unknown;
      };
      return {
        ...item,
        createdAt: (item.createdAt as Date).toISOString(),
        updatedAt: (item.updatedAt as Date).toISOString(),
        acquisitionDate: (item.acquisitionDate as Date).toISOString(),
        voitureModel: item.VoitureModel,
      };
    });

    return { success: true, data: serializedStock };
  } catch (error) {
    console.error("Error fetching stock disponible:", error);
    return { success: false, error: "Failed to fetch stock" };
  }
}

export async function getStockByModel(modelId: string) {
  try {
    const stock = await prisma.stockDisponible.findMany({
      where: {
        voitureModelId: modelId,
      },
      include: {
        VoitureModel: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // Remap for frontend compatibility
    const serializedStock = (stock as unknown[]).map((s: unknown) => {
      const item = s as Record<string, unknown> & {
        createdAt: Date;
        updatedAt: Date;
        acquisitionDate: Date;
        VoitureModel?: unknown;
      };
      return {
        ...item,
        createdAt: (item.createdAt as Date).toISOString(),
        updatedAt: (item.updatedAt as Date).toISOString(),
        acquisitionDate: (item.acquisitionDate as Date).toISOString(),
        voitureModel: item.VoitureModel,
      };
    });

    return { success: true, data: serializedStock };
  } catch (error) {
    console.error("Error fetching stock by model:", error);
    return { success: false, error: "Failed to fetch stock" };
  }
}

export async function createStockDisponible(data: {
  voitureModelId: string;
  couleur: string;
  motorisation: string;
  transmission: string;
  quantity: number;
  acquisitionDate?: Date;
}) {
  try {
    // Check if this exact combination already exists
    const existingStock = await prisma.stockDisponible.findFirst({
      where: {
        voitureModelId: data.voitureModelId,
        couleur: data.couleur,
        motorisation: data.motorisation,
        transmission: data.transmission,
      },
    });

    if (existingStock) {
      // Update the quantity
      const updatedStock = await prisma.stockDisponible.update({
        where: { id: existingStock.id },
        data: {
          quantity: existingStock.quantity + data.quantity,
          updatedAt: new Date(),
        },
      });
      return { success: true, data: updatedStock };
    } else {
      // Create new stock entry
      const stock = await prisma.stockDisponible.create({
        data: {
          id: crypto.randomUUID(),
          voitureModelId: data.voitureModelId,
          couleur: data.couleur,
          motorisation: data.motorisation,
          transmission: data.transmission,
          quantity: data.quantity,
          acquisitionDate: data.acquisitionDate || new Date(),
          updatedAt: new Date(),
        },
      });
      return { success: true, data: stock };
    }
  } catch (error) {
    console.error("Error creating stock:", error);
    return { success: false, error: "Failed to create stock" };
  }
}

export async function updateStockQuantity(stockId: string, quantity: number) {
  try {
    const stock = await prisma.stockDisponible.update({
      where: { id: stockId },
      data: {
        quantity,
        updatedAt: new Date(),
      },
    });
    return { success: true, data: stock };
  } catch (error) {
    console.error("Error updating stock quantity:", error);
    return { success: false, error: "Failed to update stock" };
  }
}

export async function deleteStockDisponible(stockId: string) {
  try {
    await prisma.stockDisponible.delete({
      where: { id: stockId },
    });
    return { success: true };
  } catch (error) {
    console.error("Error deleting stock:", error);
    return { success: false, error: "Failed to delete stock" };
  }
}

export async function getStockStatistics() {
  try {
    const totalStock = await prisma.stockDisponible.aggregate({
      _sum: {
        quantity: true,
      },
    });

    const stockByModel = await prisma.stockDisponible.groupBy({
      by: ["voitureModelId"],
      _sum: {
        quantity: true,
      },
    });

    const stockByColor = await prisma.stockDisponible.groupBy({
      by: ["couleur"],
      _sum: {
        quantity: true,
      },
    });

    const stockByMotorisation = await prisma.stockDisponible.groupBy({
      by: ["motorisation"],
      _sum: {
        quantity: true,
      },
    });

    return {
      success: true,
      data: {
        totalVehicles: totalStock._sum.quantity || 0,
        byModel: stockByModel.length,
        byColor: stockByColor,
        byMotorisation: stockByMotorisation,
      },
    };
  } catch (error) {
    console.error("Error fetching stock statistics:", error);
    return { success: false, error: "Failed to fetch statistics" };
  }
}

export async function attributeSparePart(data: {
  sparePartId: string;
  equipeId: string;
  ordreMontageId: string;
  quantity: number;
}) {
  if (!(await getActiveRoleUser([UserRole.MAGASINIER]))) {
    return { success: false, error: "Accès réservé au magasinier actif." };
  }
  const montages = await prisma.montage.findMany({
    where: { OR: [{ ordreMontageId: data.ordreMontageId }, { no_chassis: data.ordreMontageId }] },
    select: { id: true },
    take: 2,
  });
  if (montages.length !== 1) return { success: false, error: "Montage introuvable ou ambigu." };
  return allocateReservedPieces({
    equipeId: data.equipeId,
    montageId: montages[0].id,
    spareParts: [{ id: data.sparePartId, quantity: data.quantity }],
  });
}

export async function saveSparePartAttribution(data: {
  equipeId: string;
  montageId: string;
  spareParts: { id: string; quantity: number }[];
}) {
  const result = await allocateReservedPieces(data);
  if (result.success) {
    revalidatePath("/magasinier/attributionpieces");
    revalidatePath(`/magasinier/attributionpieces/${data.equipeId}`);
  }
  return result;
}
