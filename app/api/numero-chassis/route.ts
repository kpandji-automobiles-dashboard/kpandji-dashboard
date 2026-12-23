import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { Motorisation, Prisma, UserRole } from '@prisma/client'
import { z } from 'zod'
import { getActiveRoleUser } from '@/lib/require-active-role'

const chassisSchema = z.object({
  chassisNumber: z.string().trim().min(1).transform(value => value.toUpperCase()),
  motorisation: z.nativeEnum(Motorisation),
  numeroConteneur: z.string().trim().min(1),
}).strict()

export async function GET() {
  try {
    if (!(await getActiveRoleUser([UserRole.MANAGER, UserRole.CHEFUSINE]))) {
      return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    }
    const numeroChassis = await prisma.numeroChassis.findMany({
      include: {
        OrdreMontage: {
          select: {
            id: true,
            ordreMontageFlag: true,
            Voiture: {
              include: {
                VoitureModel: true
              }
            },
            Commande: {
              include: {
                Client: true,
                Client_entreprise: true,
                Montage_Commande_montageIdToMontage: true
              }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' },
    })

    const chassisWithOrders = numeroChassis.map(({ OrdreMontage, ...chassis }) => ({
      ...chassis,
      ordreMontages: OrdreMontage.map(({ Voiture, Commande, ...ordreMontage }) => ({
        ...ordreMontage,
        voiture: Voiture
          ? { ...Voiture, voitureModel: Voiture.VoitureModel }
          : null,
        commande: Commande
          ? {
              ...Commande,
              client: Commande.Client,
              clientEntreprise: Commande.Client_entreprise,
            }
          : null,
      })),
    }))

    return NextResponse.json(chassisWithOrders, { status: 200 })
  } catch (error) {
    console.error('Error fetching numero chassis:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la récupération des numéros de châssis', details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await getActiveRoleUser([UserRole.MANAGER]))) {
      return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    }
    const parsed = chassisSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: 'Données invalides' }, { status: 400 })
    const { chassisNumber, motorisation, numeroConteneur } = parsed.data

    const numeroChassis = await prisma.numeroChassis.create({
      data: {
        id: crypto.randomUUID(),
        updatedAt: new Date(),
        chassisNumber,
        motorisation,
        numeroConteneur,
      },
    })

    return NextResponse.json(numeroChassis, { status: 201 })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ error: 'Ce VIN existe déjà' }, { status: 409 })
    }
    console.error('Error creating numero chassis:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la création du numéro de châssis' },
      { status: 500 }
    )
  }
}
