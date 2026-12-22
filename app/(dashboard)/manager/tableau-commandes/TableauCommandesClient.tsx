'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { 
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { 
  Package, 
  ShoppingCart,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Minus,
  Car,
  AlertCircle,
  BarChart3,
  Truck,
  RefreshCw,
  WifiOff,
  AlertTriangle,
  Send
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'

type CommandeType = {
  id: string
  couleur: string | null
  motorisation: string | null
  transmission: string | null
  nbr_portes: string | null
  prix_unitaire: number | null
  date_livraison: Date | string
  createdAt: Date | string
  updatedAt: Date | string
  etapeCommande: string
  commandeFlag: string
  numChassis?: string | null
  voitureModel: {
    id: string
    model: string
    description?: string | null
    fiche_technique?: string | null
    image?: string | null
    couleur?: string | null
  } | null
  client: {
    nom: string
    email?: string | null
    telephone?: string | null
    localisation?: string | null
    commercial?: string | null
    entreprise?: string | null
    secteur_activite?: string | null
    status_client?: string | null
    premiere_commande?: boolean
  } | null
  clientEntreprise: {
    nom_entreprise: string
    sigle?: string | null
    email?: string | null
    telephone?: string | null
    nom_personne_contact?: string | null
    fonction_personne_contact?: string | null
    email_personne_contact?: string | null
    telephone_personne_contact?: string | null
    localisation?: string | null
    secteur_activite?: string | null
    flotte_vehicules?: boolean | null
    flotte_vehicules_description?: string | null
    status_client?: string | null
  } | null
}

type Props = {
  commandes: CommandeType[]
  error?: string | null
  isLoading?: boolean
}

type GroupedRow = {
  model: string
  couleurs: string[]
  transmissions: string[]
  motorisations: string[]
  portes: string[]
  total: number
  vendu: number
  disponible: number
  enAttente: number
  commandeIds: string[]
  conteneursNeeded: number
}

type OrderConfig = { minQuantity: number; conteneursPerMinOrder: number }

/** Most specific patterns first — order matters for DJETRAN variants. */
const ORDER_RULES: Array<OrderConfig & { patterns: string[] }> = [
  { patterns: ['KPANDJI DJETRAN PLUS', 'DJETRAN PLUS'], minQuantity: 2, conteneursPerMinOrder: 1 },
  { patterns: ['KPANDJI DJETRAN BVA DIESEL', 'DJETRAN BVA DIESEL'], minQuantity: 3, conteneursPerMinOrder: 1 },
  { patterns: ['KPANDJI DJETRAN BVM DIESEL', 'DJETRAN BVM DIESEL'], minQuantity: 3, conteneursPerMinOrder: 1 },
  { patterns: ['KPANDJI DJETRAN BVM ESSENCE', 'DJETRAN BVM ESSENCE'], minQuantity: 3, conteneursPerMinOrder: 1 },
  { patterns: ['KPANDJI DJETRAN BVA ESSENCE', 'DJETRAN BVA ESSENCE'], minQuantity: 3, conteneursPerMinOrder: 1 },
  { patterns: ['KPANDJI CAVALLY', 'CAVALLY'], minQuantity: 8, conteneursPerMinOrder: 3 },
  { patterns: ['KPANDJI LATHAYE', 'LATHAYE'], minQuantity: 3, conteneursPerMinOrder: 1 },
  { patterns: ['KPANDJI BANCO', 'BANCO'], minQuantity: 11, conteneursPerMinOrder: 2 },
  { patterns: ['KPANDJI SOURALAY', 'SOURALAY'], minQuantity: 3, conteneursPerMinOrder: 1 },
]

const getOrderConfig = (model: string | null): OrderConfig => {
  if (!model) return { minQuantity: 0, conteneursPerMinOrder: 0 }

  const modelUpper = model.toUpperCase().trim().replace(/\s+/g, ' ')

  for (const rule of ORDER_RULES) {
    if (rule.patterns.some((pattern) => modelUpper.includes(pattern))) {
      return {
        minQuantity: rule.minQuantity,
        conteneursPerMinOrder: rule.conteneursPerMinOrder,
      }
    }
  }

  return { minQuantity: 0, conteneursPerMinOrder: 0 }
}

function formatDate(value: Date | string | null | undefined) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('fr-FR')
}

function formatPrix(value: number | null | undefined) {
  if (value == null) return null
  return new Intl.NumberFormat('fr-FR').format(value) + ' F'
}

function nomClient(commande: CommandeType) {
  const raw = commande as CommandeType & {
    Client?: { nom?: string | null } | null
    Client_entreprise?: { nom_entreprise?: string | null; nom_personne_contact?: string | null } | null
  }
  return (
    commande.client?.nom ||
    raw.Client?.nom ||
    commande.clientEntreprise?.nom_personne_contact ||
    raw.Client_entreprise?.nom_personne_contact ||
    commande.clientEntreprise?.nom_entreprise ||
    raw.Client_entreprise?.nom_entreprise ||
    null
  )
}

function nomsDe(commandes: CommandeType[], row: GroupedRow) {
  return commandes
    .filter((commande) => row.commandeIds.includes(commande.id))
    .map(nomClient)
    .filter((nom): nom is string => Boolean(nom))
    .filter((nom, index, noms) => noms.indexOf(nom) === index)
}

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="break-words text-sm font-semibold text-slate-900">{value}</p>
    </div>
  )
}

const TableauCommandesClient = ({ commandes, error, isLoading }: Props) => {
  const router = useRouter()
  const [isRetrying, setIsRetrying] = React.useState(false)
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [isSaving, setIsSaving] = React.useState(false)
  const [selectedRow, setSelectedRow] = React.useState<GroupedRow | null>(null)
  
  const handleRetry = () => {
    setIsRetrying(true)
    router.refresh()
    setTimeout(() => setIsRetrying(false), 2000)
  }

  const charger = (row: GroupedRow) => {
    const params = new URLSearchParams({
      commandeIds: JSON.stringify(row.commandeIds),
      model: row.model,
      conteneursNeeded: row.conteneursNeeded.toString(),
      total: row.total.toString(),
    })
    router.push(`/manager/tableau-commandes/charger-conteneur?${params.toString()}`)
  }
  
  // Group commandes by voitureModel only (ignoring color differences)
  const tableData = React.useMemo(() => {
    const groups: Record<string, CommandeType[]> = {}
    
    commandes.forEach((commande) => {
      const model = commande.voitureModel?.model || 'N/A'
      
      // Group only by model
      if (!groups[model]) {
        groups[model] = []
      }
      groups[model].push(commande)
    })
    
    // Convert to table rows - split into groups based on minimum order
    const rows: GroupedRow[] = []
    
    Object.entries(groups).forEach(([model, groupCommandes]) => {
      const config = getOrderConfig(model)
      const minQuantity = config.minQuantity || 0
      
      // Collect all unique values for each characteristic (from all commandes of this model)
      const couleurs = Array.from(new Set(
        groupCommandes
          .map(c => c.couleur)
          .filter(c => c !== null && c !== 'N/A')
      )) as string[]
      
      const transmissions = Array.from(new Set(
        groupCommandes
          .map(c => c.transmission)
          .filter(c => c !== null && c !== 'N/A')
      )) as string[]
      
      const motorisations = Array.from(new Set(
        groupCommandes
          .map(c => c.motorisation)
          .filter(c => c !== null && c !== 'N/A')
      )) as string[]
      
      const portes = Array.from(new Set(
        groupCommandes
          .map(c => c.nbr_portes)
          .filter(c => c !== null && c !== 'N/A')
      )) as string[]
      
      const totalVendu = groupCommandes.filter(c => c.commandeFlag === 'VENDUE').length
      const totalDisponible = groupCommandes.filter(c => c.commandeFlag === 'DISPONIBLE').length
      const totalCommandes = groupCommandes.length
      
      // If no minimum order, create one row with all commandes
      if (minQuantity === 0) {
        rows.push({
          model,
          couleurs,
          transmissions,
          motorisations,
          portes,
          total: 0,
          vendu: totalVendu,
          disponible: totalDisponible,
          enAttente: 0,
          commandeIds: groupCommandes.map(c => c.id),
          conteneursNeeded: 0
        })
      } else {
        // Split commandes into groups based on minimum order
        const completeGroups = Math.floor(totalCommandes / minQuantity)
        const remainingCommandes = totalCommandes % minQuantity
        const conteneursPerGroup = config.conteneursPerMinOrder
        
        // Create a row for each complete group
        for (let i = 0; i < completeGroups; i++) {
          const startIdx = i * minQuantity
          const endIdx = startIdx + minQuantity
          const groupCommandesSlice = groupCommandes.slice(startIdx, endIdx)
          
          const groupVendu = groupCommandesSlice.filter(c => c.commandeFlag === 'VENDUE').length
          const groupDisponible = groupCommandesSlice.filter(c => c.commandeFlag === 'DISPONIBLE').length
          
          rows.push({
            model,
            couleurs,
            transmissions,
            motorisations,
            portes,
            total: minQuantity,
            vendu: groupVendu,
            disponible: groupDisponible,
            enAttente: 0, // Complete group, so enAttente is 0
            commandeIds: groupCommandesSlice.map(c => c.id),
            conteneursNeeded: conteneursPerGroup
          })
        }
        
        // Create a row for remaining commandes if any
        if (remainingCommandes > 0) {
          const startIdx = completeGroups * minQuantity
          const remainingCommandesSlice = groupCommandes.slice(startIdx)
          
          const remainingVendu = remainingCommandesSlice.filter(c => c.commandeFlag === 'VENDUE').length
          const remainingDisponible = remainingCommandesSlice.filter(c => c.commandeFlag === 'DISPONIBLE').length
          
          // Calculate how many commandes are still needed to complete the group
          // enAttente should show how many MORE commandes are needed
          // If remainingCommandes < minQuantity, we need (minQuantity - remainingCommandes) more
          // We store it as negative to indicate incomplete group, but display the positive value
          const commandesNeeded = minQuantity - remainingCommandes
          
          rows.push({
            model,
            couleurs,
            transmissions,
            motorisations,
            portes,
            total: minQuantity,
            vendu: remainingVendu,
            disponible: remainingDisponible,
            enAttente: -commandesNeeded, // Stored as negative: -1 means 1 more needed, -2 means 2 more needed, etc.
            commandeIds: remainingCommandesSlice.map(c => c.id),
            conteneursNeeded: 0 // Incomplete group, no conteneurs needed
          })
        }
      }
    })
    
    // Sort by model name
    return rows.sort((a, b) => a.model.localeCompare(b.model))
  }, [commandes])

  // Calculate summary statistics
  const summaryStats = React.useMemo(() => {
    const totalVendu = tableData.reduce((sum, row) => sum + row.vendu, 0)
    const totalDisponible = tableData.reduce((sum, row) => sum + row.disponible, 0)
    const totalRequired = tableData.reduce((sum, row) => sum + row.total, 0)
    const totalEnAttente = tableData.reduce((sum, row) => sum + Math.max(0, -row.enAttente), 0)
    const totalSurplus = tableData.reduce((sum, row) => sum + Math.max(0, row.enAttente), 0)
    const completeGroups = tableData.filter(row => row.enAttente >= 0 && row.total > 0).length
    const incompleteGroups = tableData.filter(row => row.enAttente < 0 && row.total > 0).length

    return {
      totalVendu,
      totalDisponible,
      totalRequired,
      totalEnAttente,
      totalSurplus,
      completeGroups,
      incompleteGroups,
      totalGroups: tableData.length
    }
  }, [tableData])

  // Get models with en attente quantities
  const modelsEnAttente = React.useMemo(() => {
    return tableData
      .filter(row => row.enAttente < 0 && row.total > 0)
      .map(row => {
        // Find the voitureModelId from commandes
        const firstCommande = commandes.find(c => 
          c.voitureModel?.model === row.model && row.commandeIds.includes(c.id)
        )
        return {
          model: row.model,
          voitureModelId: firstCommande?.voitureModel?.id || null,
          qteEnAttente: Math.abs(row.enAttente),
          commandeId: row.commandeIds[0] || '', // Use first commandeId for the CommandeEnAttente record
        }
      })
      .filter(item => item.voitureModelId && item.commandeId)
  }, [tableData, commandes])

  // Handle save to CommandeEnAttente
  const handleDiffuserAuxCommerciaux = async () => {
    if (modelsEnAttente.length === 0) {
      toast.error('Aucun modèle en attente à diffuser')
      return
    }

    setIsSaving(true)
    try {
      const promises = modelsEnAttente.map(async (item) => {
        const response = await fetch('/api/commande-en-attente', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            voitureModelId: item.voitureModelId,
            qteCommandeEnAttente: item.qteEnAttente,
            commandeId: item.commandeId,
          }),
        })

        if (!response.ok) {
          const error = await response.json()
          throw new Error(error.error || 'Erreur lors de la sauvegarde')
        }

        return response.json()
      })

      await Promise.all(promises)
      toast.success(`${modelsEnAttente.length} modèle(s) diffusé(s) aux commerciaux avec succès`)
      setDialogOpen(false)
      router.refresh()
    } catch (error) {
      console.error('Error saving CommandeEnAttente:', error)
      toast.error(error instanceof Error ? error.message : 'Erreur lors de la diffusion')
    } finally {
      setIsSaving(false)
    }
  }

  // Show error state
  if (error) {
    const errorLower = error.toLowerCase()
    const isConnectionError = 
      errorLower.includes('connection') || 
      errorLower.includes('connexion') ||
      errorLower.includes('closed') ||
      errorLower.includes('reset') ||
      errorLower.includes('kind: closed') ||
      errorLower.includes('kind: connectionreset') ||
      errorLower.includes('connectionreset') ||
      errorLower.includes('connection closed') ||
      errorLower.includes('postgresql connection') ||
      errorLower.includes('p1001')
    
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-purple-50/20 p-4 md:p-6 lg:p-8">
        <div className="max-w-[1920px] mx-auto">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
            <div className="flex items-center gap-3">
              <div className="bg-gradient-to-br from-blue-600 via-purple-600 to-pink-600 p-3 md:p-4 rounded-2xl shadow-lg">
                <ShoppingCart className="h-6 w-6 md:h-7 md:w-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl md:text-3xl lg:text-4xl font-bold bg-gradient-to-r from-gray-900 via-blue-900 to-purple-900 bg-clip-text text-transparent">
                  Tableau des Commandes Validées
                </h1>
                <p className="text-gray-600 mt-1 text-sm md:text-base lg:text-lg">
                  Analyse des commandes groupées par modèle et caractéristiques
                </p>
              </div>
            </div>
          </div>

          {/* Error Card */}
          <Card className="shadow-xl border-0 overflow-hidden max-w-2xl mx-auto">
            <CardContent className="p-8">
              <div className="flex flex-col items-center justify-center text-center space-y-6">
                <div className={`p-6 rounded-full ${
                  isConnectionError 
                    ? 'bg-red-100 dark:bg-red-900/20' 
                    : 'bg-amber-100 dark:bg-amber-900/20'
                }`}>
                  {isConnectionError ? (
                    <WifiOff className="h-16 w-16 text-red-600" />
                  ) : (
                    <AlertTriangle className="h-16 w-16 text-amber-600" />
                  )}
                </div>
                
                <div className="space-y-2">
                  <h2 className="text-2xl md:text-3xl font-bold text-gray-900">
                    {isConnectionError ? 'Erreur de Connexion' : 'Erreur de Chargement'}
                  </h2>
                  <p className="text-gray-600 text-base md:text-lg max-w-md">
                    {isConnectionError 
                      ? 'La connexion à la base de données a été interrompue. Veuillez réessayer.'
                      : 'Une erreur s\'est produite lors du chargement des données.'}
                  </p>
                  {error && (
                    <div className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200">
                      <p className="text-sm text-gray-600 font-mono break-all">
                        {error}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-4 pt-4">
                  <Button
                    onClick={handleRetry}
                    disabled={isRetrying}
                    className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white px-8 py-6 text-lg font-semibold shadow-lg hover:shadow-xl transition-all"
                  >
                    {isRetrying ? (
                      <>
                        <RefreshCw className="h-5 w-5 mr-2 animate-spin" />
                        Reconnexion...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-5 w-5 mr-2" />
                        Réessayer
                      </>
                    )}
                  </Button>
                  <Button
                    onClick={() => router.back()}
                    variant="outline"
                    className="px-8 py-6 text-lg font-semibold border-2"
                  >
                    Retour
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  // Show loading state
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-purple-50/20 p-4 md:p-6 lg:p-8">
        <div className="max-w-[1920px] mx-auto">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
            <div className="flex items-center gap-3">
              <div className="bg-gradient-to-br from-blue-600 via-purple-600 to-pink-600 p-3 md:p-4 rounded-2xl shadow-lg">
                <ShoppingCart className="h-6 w-6 md:h-7 md:w-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl md:text-3xl lg:text-4xl font-bold bg-gradient-to-r from-gray-900 via-blue-900 to-purple-900 bg-clip-text text-transparent">
                  Tableau des Commandes Validées
                </h1>
                <p className="text-gray-600 mt-1 text-sm md:text-base lg:text-lg">
                  Analyse des commandes groupées par modèle et caractéristiques
                </p>
              </div>
            </div>
          </div>

          {/* Loading Card */}
          <Card className="shadow-xl border-0 overflow-hidden">
            <CardContent className="p-16">
              <div className="flex flex-col items-center justify-center space-y-6">
                <RefreshCw className="h-12 w-12 text-blue-600 animate-spin" />
                <p className="text-xl font-semibold text-gray-700">
                  Chargement des données...
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 p-3 sm:p-4 md:p-6 lg:p-8">
      <div className="mx-auto max-w-[1920px] space-y-4 md:space-y-6">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-slate-950 p-3 text-white">
            <ShoppingCart className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl lg:text-3xl">
              Tableau des Commandes Validées
            </h1>
            <p className="text-sm text-slate-500">
              Commandes groupées par modèle
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
          {/* Total Commandes */}
          <Card className="shadow-lg border-0 overflow-hidden bg-gradient-to-br from-blue-500 to-blue-600 text-white">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-blue-100 text-sm font-medium mb-1">Total Commandes</p>
                  <p className="text-2xl font-bold sm:text-3xl">{commandes.length}</p>
                </div>
                <div className="bg-white/20 p-3 rounded-xl backdrop-blur-sm">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Total Vendu */}
          <Card className="shadow-lg border-0 overflow-hidden bg-gradient-to-br from-red-500 to-red-600 text-white">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-red-100 text-sm font-medium mb-1">Total Vendu</p>
                  <p className="text-2xl font-bold sm:text-3xl">{summaryStats.totalVendu}</p>
                </div>
                <div className="bg-white/20 p-3 rounded-xl backdrop-blur-sm">
                  <TrendingUp className="h-6 w-6" />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Total Disponible */}
          <Card className="shadow-lg border-0 overflow-hidden bg-gradient-to-br from-green-500 to-emerald-600 text-white">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-green-100 text-sm font-medium mb-1">Total Disponible</p>
                  <p className="text-2xl font-bold sm:text-3xl">{summaryStats.totalDisponible}</p>
                </div>
                <div className="bg-white/20 p-3 rounded-xl backdrop-blur-sm">
                  <Package className="h-6 w-6" />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Groupes Complets */}
          <Card className="shadow-lg border-0 overflow-hidden bg-gradient-to-br from-purple-500 to-purple-600 text-white">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-purple-100 text-sm font-medium mb-1">Groupes Complets</p>
                  <p className="text-2xl font-bold sm:text-3xl">{summaryStats.completeGroups}</p>
                  <p className="text-purple-200 text-xs mt-1">
                    {summaryStats.incompleteGroups} incomplets
                  </p>
                </div>
                <div className="bg-white/20 p-3 rounded-xl backdrop-blur-sm">
                  <BarChart3 className="h-6 w-6" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Additional Stats Row */}
        <div className="grid grid-cols-2 gap-2 sm:gap-4 md:grid-cols-3">
          <Card 
            onClick={() => setDialogOpen(true)}
            className="col-span-2 cursor-pointer border border-orange-200 bg-gradient-to-br from-orange-50 to-amber-50 shadow-md md:col-span-1"
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-orange-700 text-sm font-medium">En Attente</p>
                  <p className="text-2xl font-bold text-orange-600">{summaryStats.totalEnAttente}</p>
                </div>
                <AlertCircle className="h-5 w-5 text-orange-500" />
              </div>
              <div>
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="mt-2" 
                  onClick={(e) => {
                    e.stopPropagation()
                    setDialogOpen(true)
                  }}
                >
                  <Send className="h-4 w-4 mr-2" />
                  Diffuser aux commerciaux
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-md border border-blue-200 bg-gradient-to-br from-blue-50 to-cyan-50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-blue-700 text-sm font-medium">Total Requis</p>
                  <p className="text-2xl font-bold text-blue-600">{summaryStats.totalRequired}</p>
                </div>
                <Truck className="h-5 w-5 text-blue-500" />
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-md border border-green-200 bg-gradient-to-br from-green-50 to-emerald-50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-green-700 text-sm font-medium">Surplus</p>
                  <p className="text-2xl font-bold text-green-600">{summaryStats.totalSurplus}</p>
                </div>
                <TrendingUp className="h-5 w-5 text-green-500" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Table */}
        <Card className="shadow-xl border-0 overflow-hidden bg-white/90 backdrop-blur-sm">
          <CardHeader className="bg-gradient-to-br from-blue-600 via-purple-600 to-blue-700 text-white border-0 pb-6">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="bg-white/20 p-2.5 rounded-xl backdrop-blur-sm">
                  <Car className="h-6 w-6" />
                </div>
    <div>
                  <CardTitle className="text-white text-xl md:text-2xl">Tableau des Commandes</CardTitle>
                  <p className="text-blue-100 text-sm mt-0.5">
                    {tableData.length} ligne{tableData.length > 1 ? 's' : ''} de données • Analyse détaillée par modèle
                  </p>
                </div>
              </div>
              <Badge variant="secondary" className="bg-white/20 text-white border-white/30 text-sm px-4 py-2">
                <BarChart3 className="h-4 w-4 mr-2" />
                Vue analytique
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-4 md:p-6">
            {tableData.length > 0 ? (
              <>
              <div className="grid gap-3 md:hidden">
                {tableData.map((row, index) => {
                  const isComplete = row.enAttente >= 0 && row.total > 0
                  const isIncomplete = row.enAttente < 0 && row.total > 0
                  const attente = row.enAttente > 0 ? `+${row.enAttente}` : row.enAttente < 0 ? String(Math.abs(row.enAttente)) : '0'
                  return (
                    <article key={index} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                      <button type="button" onClick={() => setSelectedRow(row)} className="w-full text-left">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-semibold text-slate-950">{row.model}</h3>
                          {isComplete && <Badge className="shrink-0 bg-emerald-600 text-white">Complet</Badge>}
                          {isIncomplete && <Badge className="shrink-0 bg-orange-500 text-white">Incomplet</Badge>}
                        </div>
                        <p className="mt-1 text-sm font-medium text-slate-600">{nomsDe(commandes, row).join(' · ') || 'Client non renseigné'}</p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {row.couleurs.map((couleur) => <Badge key={couleur} variant="outline">{couleur}</Badge>)}
                          {row.transmissions.map((item) => <Badge key={item} variant="outline">{item}</Badge>)}
                          {row.motorisations.map((item) => <Badge key={item} variant="outline">{item}</Badge>)}
                          {row.portes.map((item) => <Badge key={item} variant="outline">{item} p.</Badge>)}
                        </div>
                      </button>
                      <div className="mt-4 grid grid-cols-4 gap-1 border-t border-slate-100 pt-3 text-center">
                        <div><p className="text-[10px] font-bold uppercase text-slate-400">Total</p><p className="text-base font-semibold text-slate-950">{row.total || '—'}</p></div>
                        <div><p className="text-[10px] font-bold uppercase text-slate-400">Vendu</p><p className="text-base font-semibold text-rose-600">{row.vendu}</p></div>
                        <div><p className="text-[10px] font-bold uppercase text-slate-400">Dispo</p><p className="text-base font-semibold text-emerald-600">{row.disponible}</p></div>
                        <div><p className="text-[10px] font-bold uppercase text-slate-400">Attente</p><p className="text-base font-semibold text-orange-600">{attente}</p></div>
                      </div>
                      <Button
                        size="sm"
                        disabled={!isComplete || row.total === 0}
                        onClick={() => charger(row)}
                        className="mt-3 w-full"
                      >
                        <Truck className="mr-2 h-4 w-4" />
                        Charger
                      </Button>
                    </article>
                  )
                })}
              </div>
              <div className="hidden overflow-x-auto rounded-lg border border-gray-200 md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-gradient-to-r from-blue-50 via-purple-50 to-blue-50 hover:bg-gradient-to-r hover:from-blue-50 hover:via-purple-50 hover:to-blue-50">
                      <TableHead className="font-bold text-gray-900 text-sm md:text-base py-4">
                        <div className="flex items-center gap-2">
                          <Car className="h-4 w-4 text-blue-600" />
                          <span>Modèle & Caractéristiques</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-bold text-gray-900 text-center text-sm md:text-base py-4">
                        <div className="flex items-center justify-center gap-2">
                          <Truck className="h-4 w-4 text-blue-600" />
                          <span>Total</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-bold text-gray-900 text-center text-sm md:text-base py-4">
                        <div className="flex items-center justify-center gap-2">
                          <TrendingUp className="h-4 w-4 text-red-500" />
                          <span>Vendu</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-bold text-gray-900 text-center text-sm md:text-base py-4">
                        <div className="flex items-center justify-center gap-2">
                          <Package className="h-4 w-4 text-green-500" />
                          <span>Disponible</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-bold text-gray-900 text-center text-sm md:text-base py-4">
                        <div className="flex items-center justify-center gap-2">
                          <AlertCircle className="h-4 w-4 text-orange-500" />
                          <span>En attente</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-bold text-gray-900 text-center text-sm md:text-base py-4">
                        <div className="flex items-center justify-center gap-2">
                          <Package className="h-4 w-4 text-purple-500" />
                          <span>Action</span>
                        </div>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tableData.map((row, index) => {
                      const isComplete = row.enAttente >= 0 && row.total > 0
                      const isIncomplete = row.enAttente < 0 && row.total > 0
                      
                      return (
                        <TableRow 
                          key={index}
                          className={`transition-all duration-200 ${
                            isComplete 
                              ? 'bg-green-50/50 hover:bg-green-50 border-l-4 border-l-green-500' 
                              : isIncomplete
                              ? 'bg-orange-50/50 hover:bg-orange-50 border-l-4 border-l-orange-500'
                              : 'hover:bg-blue-50/50 border-l-4 border-l-transparent'
                          }`}
                        >
                          <TableCell className="font-medium py-4">
                            <button
                              type="button"
                              onClick={() => setSelectedRow(row)}
                              className="w-full space-y-2 rounded-xl px-2 py-1 text-left transition hover:bg-white/80"
                            >
                              <div className="flex items-center gap-2 flex-wrap">
                                <div className="font-bold text-gray-900 text-base">{row.model}</div>
                                {isComplete && (
                                  <Badge className="bg-green-500 text-white text-xs">
                                    <CheckCircle2 className="h-3 w-3 mr-1" />
                                    Complet
                                  </Badge>
                                )}
                                {isIncomplete && (
                                  <Badge className="bg-orange-500 text-white text-xs">
                                    <AlertCircle className="h-3 w-3 mr-1" />
                                    Incomplet
                                  </Badge>
                                )}
                              </div>
                              <p className="text-sm font-medium text-slate-700">
                                {nomsDe(commandes, row).join(' · ') || 'Client non renseigné'}
                              </p>
                              <div className="flex flex-wrap gap-2 text-xs md:text-sm">
                                {row.couleurs.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {row.couleurs.map((couleur, idx) => (
                                      <Badge key={idx} variant="outline" className="text-gray-600 border-gray-300">
                                        🎨 {couleur}
                                      </Badge>
                                    ))}
                                  </div>
                                )}
                                {row.transmissions.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {row.transmissions.map((transmission, idx) => (
                                      <Badge key={idx} variant="outline" className="text-gray-600 border-gray-300">
                                        ⚙️ {transmission}
                                      </Badge>
                                    ))}
                                  </div>
                                )}
                                {row.motorisations.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {row.motorisations.map((motorisation, idx) => (
                                      <Badge key={idx} variant="outline" className="text-gray-600 border-gray-300">
                                        🔧 {motorisation}
                                      </Badge>
                                    ))}
                                  </div>
                                )}
                                {row.portes.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {row.portes.map((porte, idx) => (
                                      <Badge key={idx} variant="outline" className="text-gray-600 border-gray-300">
                                        🚪 {porte}
                                      </Badge>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </button>
                          </TableCell>
                          <TableCell className="text-center py-4">
                            <div className="flex flex-col items-center">
                              <span className="font-bold text-blue-600 text-lg md:text-xl">{row.total || '-'}</span>
                              {row.total > 0 && (
                                <span className="text-xs text-gray-500 mt-1">minimum</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-center py-4">
                            <div className="flex flex-col items-center">
                              <span className="font-bold text-red-600 text-lg md:text-xl">{row.vendu}</span>
                              {row.vendu > 0 && (
                                <div className="flex items-center gap-1 mt-1">
                                  <TrendingUp className="h-3 w-3 text-red-500" />
                                  <span className="text-xs text-gray-500">{((row.vendu / (row.vendu + row.disponible || 1)) * 100).toFixed(0)}%</span>
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-center py-4">
                            <div className="flex flex-col items-center">
                              <span className="font-bold text-green-600 text-lg md:text-xl">{row.disponible}</span>
                              {row.disponible > 0 && (
                                <div className="flex items-center gap-1 mt-1">
                                  <Package className="h-3 w-3 text-green-500" />
                                  <span className="text-xs text-gray-500">{((row.disponible / (row.vendu + row.disponible || 1)) * 100).toFixed(0)}%</span>
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-center py-4">
                            <div className="flex flex-col items-center">
                              {row.enAttente === 0 ? (
                                <div className="flex items-center gap-2">
                                  <Minus className="h-5 w-5 text-gray-400" />
                                  <span className="text-gray-400 font-medium">0</span>
                                </div>
                              ) : row.enAttente > 0 ? (
                                <div className="flex flex-col items-center">
                                  <div className="flex items-center gap-1">
                                    <TrendingUp className="h-4 w-4 text-green-500" />
                                    <span className="font-bold text-green-600 text-lg md:text-xl">+{row.enAttente}</span>
                                  </div>
                                  <Badge className="bg-green-100 text-green-700 text-xs mt-1">Surplus</Badge>
                                </div>
                              ) : (
                                <div className="flex flex-col items-center">
                                  <div className="flex items-center gap-1">
                                    <TrendingDown className="h-4 w-4 text-orange-500" />
                                    <span className="font-bold text-orange-600 text-lg md:text-xl">{Math.abs(row.enAttente)}</span>
                                  </div>
                                  <Badge className="bg-orange-100 text-orange-700 text-xs mt-1">Manquant</Badge>
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-center py-4">
                            <div className="flex items-center justify-center">
                              <Button
                                variant="default"
                                size="sm"
                                disabled={!isComplete || row.total === 0}
                                className={`shadow-md ${
                                  isComplete && row.total > 0
                                    ? 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white'
                                    : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                }`}
                                onClick={() => charger(row)}
                              >
                                <Truck className="h-4 w-4 mr-2" />
                                Charger
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                <div className="bg-gradient-to-br from-gray-100 to-gray-200 p-8 rounded-full mb-4 shadow-inner">
                  <Package className="h-16 w-16 text-gray-400" />
                </div>
                <p className="text-center font-semibold text-lg md:text-xl mb-2">Aucune commande validée</p>
                <p className="text-center text-sm md:text-base text-gray-500">
                  Les commandes validées apparaîtront ici une fois disponibles
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog open={selectedRow !== null} onOpenChange={(open) => { if (!open) setSelectedRow(null) }}>
          <DialogContent className="max-h-[90vh] w-[calc(100%-1rem)] overflow-y-auto p-4 sm:max-w-3xl sm:p-6">
            {selectedRow && (() => {
              const lignes = commandes.filter((commande) => selectedRow.commandeIds.includes(commande.id))
              const modele = lignes.find((commande) => commande.voitureModel)?.voitureModel
              return (
                <>
                  <DialogHeader>
                    <DialogTitle className="text-xl">{selectedRow.model}</DialogTitle>
                    <DialogDescription>
                      {lignes.length} commande{lignes.length > 1 ? 's' : ''} liée{lignes.length > 1 ? 's' : ''} à ce modèle
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4">
                    <section className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Véhicule</p>
                      <div className="mt-3 flex flex-col gap-4 sm:flex-row">
                        {modele?.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={modele.image} alt={selectedRow.model} className="h-20 w-28 shrink-0 rounded-xl object-cover" />
                        ) : null}
                        <div className="grid flex-1 grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                          <Detail label="Modèle" value={selectedRow.model} />
                          <Detail label="Couleur catalogue" value={modele?.couleur} />
                          <Detail label="Couleurs commandées" value={selectedRow.couleurs.join(', ') || null} />
                          <Detail label="Transmissions" value={selectedRow.transmissions.join(', ') || null} />
                          <Detail label="Motorisations" value={selectedRow.motorisations.join(', ') || null} />
                          <Detail label="Portes" value={selectedRow.portes.join(', ') || null} />
                        </div>
                      </div>
                      {modele?.description ? <p className="mt-3 text-sm text-slate-600">{modele.description}</p> : null}
                      {modele?.fiche_technique ? <p className="mt-2 text-sm text-slate-600">{modele.fiche_technique}</p> : null}
                    </section>
                    <div className="space-y-3">
                      {lignes.map((commande, index) => {
                        const raw = commande as CommandeType & {
                          Client?: CommandeType['client']
                          Client_entreprise?: CommandeType['clientEntreprise']
                        }
                        const personne = commande.client ?? raw.Client
                        const entreprise = commande.clientEntreprise ?? raw.Client_entreprise
                        const nom = nomClient(commande) || 'Client non renseigné'
                        return (
                          <article key={commande.id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                                  {entreprise ? 'Entreprise' : 'Particulier'} · {index + 1}
                                </p>
                                <h3 className="text-base font-semibold text-slate-950">{nom}</h3>
                              </div>
                              <Badge variant="outline">{commande.commandeFlag}</Badge>
                            </div>
                            <div className="mt-4 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3">
                              <Detail label="Nom du client" value={nom} />
                              <Detail label="Téléphone" value={entreprise?.telephone || personne?.telephone} />
                              <Detail label="Email" value={entreprise?.email || personne?.email} />
                              <Detail label="Localisation" value={entreprise?.localisation || personne?.localisation} />
                              <Detail label="Commercial" value={personne?.commercial} />
                              <Detail label="Statut" value={entreprise?.status_client || personne?.status_client} />
                              <Detail label="Secteur" value={entreprise?.secteur_activite || personne?.secteur_activite} />
                              <Detail label="Contact" value={entreprise?.nom_personne_contact} />
                              <Detail label="Fonction" value={entreprise?.fonction_personne_contact} />
                              <Detail label="Tél. contact" value={entreprise?.telephone_personne_contact} />
                              <Detail label="Email contact" value={entreprise?.email_personne_contact} />
                              <Detail label="Sigle" value={entreprise?.sigle} />
                              <Detail label="Entreprise" value={personne?.entreprise} />
                              <Detail label="Couleur" value={commande.couleur} />
                              <Detail label="Motorisation" value={commande.motorisation} />
                              <Detail label="Transmission" value={commande.transmission} />
                              <Detail label="Portes" value={commande.nbr_portes} />
                              <Detail label="Châssis" value={commande.numChassis} />
                              <Detail label="Prix" value={formatPrix(commande.prix_unitaire)} />
                              <Detail label="Livraison" value={formatDate(commande.date_livraison)} />
                              <Detail label="Étape" value={commande.etapeCommande} />
                            </div>
                            {entreprise?.flotte_vehicules_description ? (
                              <p className="mt-3 text-sm text-slate-600">{entreprise.flotte_vehicules_description}</p>
                            ) : null}
                          </article>
                        )
                      })}
                    </div>
                  </div>
                </>
              )
            })()}
          </DialogContent>
        </Dialog>

        {/* Dialog for En Attente */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-2xl">
                <AlertCircle className="h-6 w-6 text-orange-500" />
                Commandes en Attente
              </DialogTitle>
              <DialogDescription>
                Modèles nécessitant des commandes supplémentaires pour compléter les groupes
              </DialogDescription>
            </DialogHeader>
            
            <div className="space-y-4 py-4">
              {modelsEnAttente.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <AlertCircle className="h-12 w-12 mx-auto mb-4 text-gray-400" />
                  <p>Aucun modèle en attente</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {modelsEnAttente.map((item, index) => (
                    <Card key={index} className="border border-orange-200 bg-orange-50/50">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="bg-orange-100 p-2 rounded-lg">
                              <Car className="h-5 w-5 text-orange-600" />
                            </div>
                            <div>
                              <p className="font-semibold text-gray-900">{item.model}</p>
                              <p className="text-sm text-gray-600">Quantité en attente</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <Badge className="bg-orange-500 text-white text-lg px-4 py-1">
                              {item.qteEnAttente}
                            </Badge>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isSaving}
              >
                Annuler
              </Button>
              <Button
                onClick={handleDiffuserAuxCommerciaux}
                disabled={isSaving || modelsEnAttente.length === 0}
                className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                    Diffusion en cours...
                  </>
                ) : (
                  <>
                    <Package className="h-4 w-4 mr-2" />
                    Diffuser aux commerciaux
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}

export default TableauCommandesClient
