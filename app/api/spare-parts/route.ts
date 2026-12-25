import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { hasActiveRole } from '@/lib/require-active-role';
import { UserRole } from '@prisma/client';

export async function PATCH(request: NextRequest) {
  try {
    if (!(await hasActiveRole([UserRole.MAGASINIER]))) {
      return NextResponse.json({ error: 'Accès refusé' }, { status: 403 });
    }
    const body = await request.json();
    const { id, storageId } = body;

    if (typeof id !== 'string' || !id.trim() || typeof storageId !== 'string' || !storageId.trim()) {
      return NextResponse.json(
        { error: 'Pièce ou emplacement invalide' },
        { status: 400 }
      );
    }
    const storage = await prisma.storage.findUnique({ where: { id: storageId }, select: { id: true } });
    if (!storage) return NextResponse.json({ error: 'Emplacement introuvable' }, { status: 404 });
    const changed = await prisma.sparePart.updateMany({
      where: { id, etapeSparePart: 'VERIFIER', storageId: null,
        statusVerification: { in: ['RETROUVE', 'MODIFIE'] },
        pieceReservationAllocations: { none: { status: 'ACTIVE' } } },
      data: { storageId, etapeSparePart: 'RANGE', updatedAt: new Date() },
    });
    if (changed.count !== 1)
      return NextResponse.json({ error: 'Pièce absente ou étape de rangement invalide' }, { status: 409 });
    const sparePart = await prisma.sparePart.findUnique({ where: { id } });

    revalidatePath('/magasinier/stockage');
    revalidatePath('/magasinier/verification');

    return NextResponse.json(sparePart);
  } catch (error) {
    console.error('Error updating spare part:', error);
    return NextResponse.json(
      { error: 'Failed to update spare part' },
      { status: 500 }
    );
  }
}

