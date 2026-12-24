import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { Prisma, type StatusEquipe } from '@prisma/client'
import { UserRole } from '@prisma/client'
import { getActiveRoleUser } from '@/lib/require-active-role'
import { lockMontageOrderForMutation } from '@/lib/team-order-guard'

interface MembreInput {
  employeeId: string
  isChef?: boolean
  fonction?: string
}

export async function GET(request: NextRequest) {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE]))) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  try {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')

    const whereClause = status ? { stautsEquipe: status as StatusEquipe } : {}

    const equipes = await prisma.equipe.findMany({
      where: whereClause,
      include: {
        Employee: true,
        EquipeMembre: {
          include: {
            Employee: true
          }
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    })

    return NextResponse.json(equipes)
  } catch (error) {
    console.error('Error fetching equipes:', error)
    return NextResponse.json(
      { error: 'Failed to fetch equipes' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE]))) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  try {
    const body = await request.json()
    const { nomEquipe, mission, chefEquipeId, taches_accomplies, membres, montageId, activite } = body

    if (!nomEquipe || !chefEquipeId || !membres || membres.length === 0) {
      return NextResponse.json(
        { error: 'Missing required fields: nomEquipe, chefEquipeId, membres are required' },
        { status: 400 }
      )
    }

    const equipe = await prisma.$transaction(async (tx) => {
      if (montageId) await lockMontageOrderForMutation(tx, montageId)
      return tx.equipe.create({
      data: {
        nomEquipe,
        mission: mission || '',
        chefEquipeId,
        taches_accomplies: taches_accomplies || '',
        activite: activite || 'montage',
        montageId,
        EquipeMembre: {
          create: (membres as MembreInput[]).map((membre) => ({
            id: crypto.randomUUID(),
            updatedAt: new Date(),
            employeeId: membre.employeeId,
            qualite: membre.isChef ? 'CHEF_EQUIPE' : 'MEMBRE_EQUIPE',
            fonction: membre.fonction || ''
          }))
        }
      },
      include: {
        Employee: true,
        EquipeMembre: {
          include: {
            Employee: true
          }
        }
      }
      })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    return NextResponse.json(equipe)
  } catch (error) {
    console.error('Error creating equipe:', error)
    return NextResponse.json(
      { error: 'Failed to create equipe' },
      { status: 500 }
    )
  }
}
