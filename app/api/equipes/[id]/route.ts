import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { Prisma, UserRole } from '@prisma/client'
import { getActiveRoleUser } from '@/lib/require-active-role'
import { lockTeamOrderForMutation } from '@/lib/team-order-guard'

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE]))) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  try {
    const { id } = await params
    const body = await request.json()
    const { nomEquipe, mission, taches_accomplies, stautsEquipe, membres } = body

    // Update equipe
    const updatedEquipe = await prisma.$transaction(async (tx) => {
      await lockTeamOrderForMutation(tx, id)
      const updated = await tx.equipe.update({
      where: { id },
      data: {
        nomEquipe,
        mission,
        taches_accomplies,
        stautsEquipe,
      },
      include: {
        EquipeMembre: {
          include: {
            Employee: true
          }
        },
        Employee: true
      }
      })

    // If membres are provided, update them
    if (membres) {
      // Delete existing membres
      await tx.equipeMembre.deleteMany({
        where: { equipeId: id }
      })

      // Create new membres
      for (const membre of membres) {
        await tx.equipeMembre.create({
          data: {
            id: crypto.randomUUID(),
            updatedAt: new Date(),
            equipeId: id,
            employeeId: membre.employeeId,
            qualite: membre.isChef ? 'CHEF_EQUIPE' : 'MEMBRE_EQUIPE',
            fonction: membre.fonction,
          }
        })
      }
    }

      return updated
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    return NextResponse.json(updatedEquipe)
  } catch (error) {
    console.error('Error updating equipe:', error)
    return NextResponse.json(
      { error: 'Failed to update equipe' },
      { status: 500 }
    )
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE]))) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  try {
    const { id } = await params
    // Delete equipe with its membres in a transaction
    await prisma.$transaction(async (tx) => {
      const team = await lockTeamOrderForMutation(tx, id)
      if (team.ordreMontageId || team.Montage?.ordreMontageId)
        throw new Error('Une équipe liée à un ordre doit rester dans l’historique.')
      // First delete all EquipeMembre records associated with this equipe
      await tx.equipeMembre.deleteMany({
        where: { equipeId: id }
      })

      // Then delete the equipe
      await tx.equipe.delete({
        where: { id }
      })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting equipe:', error)
    return NextResponse.json(
      { error: 'Failed to delete equipe' },
      { status: 500 }
    )
  }
}
