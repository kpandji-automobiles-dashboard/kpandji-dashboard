import React from 'react'
import { prisma } from '@/lib/prisma'
import StockDisponibleSparePartsClient from '@/components/StockDisponibleSparePartsClient'
import UnassociatedStoredParts from '@/components/UnassociatedStoredParts'
import { getReferenceAssociationContext } from '@/lib/actions/associate-spare-parts'
import { getActiveRoleUser } from '@/lib/require-active-role'
import { UserRole } from '@prisma/client'
import { notFound } from 'next/navigation'
import { getPieceStockAvailability } from '@/lib/actions/piece-stock-availability'


export const dynamic = 'force-dynamic'

const page = async () => {
  if (!(await getActiveRoleUser([UserRole.MAGASINIER]))) notFound()
  const stockResult = await getPieceStockAvailability()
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
      <section className="mx-auto max-w-7xl space-y-4 p-6" aria-labelledby="stock-references-title">
        <div>
          <h1 id="stock-references-title" className="text-2xl font-semibold text-slate-900">Disponibilité par référence officielle</h1>
          <p className="text-sm text-slate-600">La quantité comptable ne correspond pas toujours aux pièces physiquement présentes. Seul le stock libre peut servir à une nouvelle réservation.</p>
        </div>
        {!stockResult.success ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{stockResult.error}</p> :
          stockResult.data.references.length === 0 ? <p className="rounded-lg border bg-white p-4">Aucune référence officielle.</p> :
          <div className="overflow-x-auto rounded-xl border bg-white shadow-sm"><table className="w-full text-left text-sm">
            <thead className="bg-slate-100 text-slate-700"><tr><th className="p-3">Code</th><th className="p-3">Désignation</th><th className="p-3">Stock comptable</th><th className="p-3">Présence physique au magasin</th><th className="p-3">Réservations restantes</th><th className="p-3">Stock libre</th></tr></thead>
            <tbody>{stockResult.data.references.map((reference) => <tr key={reference.id} className="border-t"><td className="p-3 font-medium">{reference.partCode}</td><td className="p-3">{reference.name}</td><td className="p-3">{reference.accountingStock}</td><td className="p-3">{reference.physicalAtStore}</td><td className="p-3">{reference.reservedRemaining}</td><td className="p-3 font-semibold text-emerald-700">{reference.freeStock}</td></tr>)}</tbody>
          </table></div>}
        {stockResult.success && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="font-semibold text-amber-950">Pièces sans référence officielle</h2>
          <p className="text-sm text-amber-900">{stockResult.data.unreferenced.length} pièce(s) physique(s), tous stades confondus. Elles ne sont pas réservables tant qu'elles ne sont pas associées à une référence officielle.</p>
          {stockResult.data.unreferenced.filter((part) => part.etapeSparePart !== 'RANGE').length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm font-medium">Voir les pièces non rangées et non référencées</summary>
            <ul className="mt-2 space-y-1 text-sm">{stockResult.data.unreferenced.filter((part) => part.etapeSparePart !== 'RANGE').map((part) => <li key={part.id}>{part.partCode} · {part.partName} · état {part.etapeSparePart} · quantité comptable {part.quantity}</li>)}</ul>
          </details>}
        </div>}
      </section>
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
