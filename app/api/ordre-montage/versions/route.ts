import { NextRequest, NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { hasActiveRole } from "@/lib/require-active-role";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    if (!(await hasActiveRole([UserRole.MANAGER, UserRole.CHEFUSINE]))) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    const commandeId = request.nextUrl.searchParams.get("commandeId");
    const ordreMontageId = request.nextUrl.searchParams.get("ordreMontageId");
    if (!commandeId && !ordreMontageId) return NextResponse.json({ error: "Commande ou ordre requis" }, { status: 400 });
    const voitureModelId = ordreMontageId
      ? (await prisma.ordreMontage.findUnique({
          where: { id: ordreMontageId },
          select: { Voiture: { select: { voitureModelId: true } } },
        }))?.Voiture.voitureModelId
      : (await prisma.commande.findUnique({ where: { id: commandeId! }, select: { voitureModelId: true } }))?.voitureModelId;
    if (!voitureModelId) return NextResponse.json({ error: "Modèle absent" }, { status: 404 });
    const versions = await prisma.modelPartListVersion.findMany({
      where: { voitureModelId },
      select: { id: true, version: true, _count: { select: { partLines: true } } },
      orderBy: { version: "desc" },
    });
    return NextResponse.json(versions.map((item) => ({ id: item.id, version: item.version, count: item._count.partLines })));
  } catch (error) {
    console.error("GET ordre-montage/versions:", error);
    return NextResponse.json({ error: "Versions indisponibles" }, { status: 503 });
  }
}
