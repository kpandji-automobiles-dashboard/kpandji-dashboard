import React from 'react'
import { prisma } from '@/lib/prisma'
import StockDisponibleSparePartsClient from '@/components/StockDisponibleSparePartsClient'
import UnassociatedStoredParts from '@/components/UnassociatedStoredParts'
import { getReferenceAssociationContext } from '@/lib/actions/associate-spare-parts'
import { getActiveRoleUser } from '@/lib/require-active-role'
import { UserRole } from '@prisma/client'
import { notFound } from 'next/navigation'


export const dynamic = 'force-dynamic'

const page = async () => {
  if (!(await getActiveRoleUser([UserRole.MAGASINIER]))) notFound()
  const associationContext = await getReferenceAssociationContext()
  // Fetch all spare parts in storage (etapeSparePart: 'RANGE')
  const sparePartsInStorage = await prisma.sparePart.findMany({
    where: {
      etapeSparePart: 'RANGE'
    },
    include: {
      Voiture: {
        include: {
          VoitureModel: true
        }
      }
    },
    orderBy: {
      createdAt: 'desc'
    }
  })

  // Serialize the data
  const serializedSpareParts = sparePartsInStorage.map(sp => ({
    ...sp,
    createdAt: sp.createdAt.toISOString(),
    updatedAt: sp.updatedAt.toISOString(),
    voiture: sp.Voiture ? {
      ...sp.Voiture,
      createdAt: sp.Voiture.createdAt.toISOString(),
      updatedAt: sp.Voiture.updatedAt.toISOString(),
      voitureModel: sp.Voiture.VoitureModel ? {
        ...sp.Voiture.VoitureModel,
        createdAt: sp.Voiture.VoitureModel.createdAt.toISOString(),
        updatedAt: sp.Voiture.VoitureModel.updatedAt.toISOString(),
      } : null
    } : null
  }))

  return (
    <div>
      <UnassociatedStoredParts
        parts={sparePartsInStorage.filter((part) => !part.pieceReferenceId).map((part) => ({
          id: part.id, partCode: part.partCode, partName: part.partName, quantity: part.quantity,
        }))}
        references={associationContext.success ? associationContext.references : []}
        pendingCodes={associationContext.success ? associationContext.pendingCodes : []}
        available={associationContext.success}
      />
      <StockDisponibleSparePartsClient spareParts={serializedSpareParts} />
    </div>
  )
}

export default page
