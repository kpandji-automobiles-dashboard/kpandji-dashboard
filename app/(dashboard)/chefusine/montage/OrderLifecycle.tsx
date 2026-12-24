"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cancelOrdreMontage, replaceOrdreMontage, releaseCancelledOrdreVin } from "@/lib/actions/ordre-montage";
import { getCancelledOrders, getOrderReplacementChain } from "@/lib/actions/ordre-montage-history";
import { getOrderReplacementOptions } from "@/lib/actions/ordre-montage-replacement-options";

type Cancelled = Awaited<ReturnType<typeof getCancelledOrders>> extends infer R
  ? R extends { success: true; data: (infer T)[] } ? T : never : never;
type Options = Awaited<ReturnType<typeof getOrderReplacementOptions>> extends infer R
  ? R extends { success: true; data: infer T } ? T : never : never;
type ActiveOrder = { id: string; ordreMontageFlag: string; vin: string; model: string };

const label = (value: string | null | undefined) => value?.trim() || "Non renseigné";
const date = (value: Date | string | null) => value ? new Date(value).toLocaleString("fr-FR") : "Non renseignée";

export default function OrderLifecycle({ activeOrders, onChanged }: { activeOrders: ActiveOrder[]; onChanged: () => Promise<boolean> }) {
  const [orders, setOrders] = useState<Cancelled[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ActiveOrder | Cancelled | null>(null);
  const [mode, setMode] = useState<"cancel" | "replace" | "release" | "chain" | null>(null);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [options, setOptions] = useState<Options | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [vinId, setVinId] = useState("");
  const [versionId, setVersionId] = useState("");
  const [chain, setChain] = useState<Cancelled[]>([]);

  const loadCancelled = useCallback(async (targetPage: number) => {
    setLoading(true); setListError("");
    try {
      const result = await getCancelledOrders(targetPage);
      if (!result.success) { setListError(result.error); return false; }
      setOrders(result.data);
      return true;
    } catch { setListError("Historique indisponible."); return false; }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadCancelled(page); }, [page, loadCancelled]);

  function open(nextMode: typeof mode, order: ActiveOrder | Cancelled) {
    setSelected(order); setMode(nextMode); setError(""); setReason(""); setConfirmed(false);
    setOptions(null); setVinId(""); setVersionId(""); setChain([]);
    if (nextMode === "replace") {
      setOptionsLoading(true);
      void getOrderReplacementOptions(order.id).then((result) => {
        if (result.success) setOptions(result.data);
        else setError(result.error);
      }).catch(() => setError("Options indisponibles.")).finally(() => setOptionsLoading(false));
    }
    if (nextMode === "chain") {
      setOptionsLoading(true);
      void getOrderReplacementChain(order.id).then((result) => {
        if (result.success) setChain(result.data);
        else setError(result.error);
      }).catch(() => setError("Historique indisponible.")).finally(() => setOptionsLoading(false));
    }
  }

  async function refreshAfterSuccess() {
    const [activeOk, historyOk] = await Promise.all([onChanged(), loadCancelled(page)]);
    if (!activeOk || !historyOk) toast.warning("Action enregistrée, mais actualisation incomplète. Rechargez la page.");
  }

  async function submit() {
    if (!selected || !mode || busy) return;
    setError(""); setBusy(true);
    try {
      let result: { success: boolean; error?: string };
      if (mode === "cancel") {
        if (!reason.trim()) { setError("Le motif est obligatoire."); return; }
        result = await cancelOrdreMontage({ ordreMontageId: selected.id, cancellationReason: reason.trim() });
      } else if (mode === "replace") {
        if (!options || !vinId || !options.historicalChangeAllowed) { setError("Choix incomplets ou historique insuffisant."); return; }
        result = await replaceOrdreMontage({ replacesOrdreMontageId: selected.id, numeroChassisId: vinId,
          voitureModelId: options.modelId, ...(versionId ? { partListVersionId: versionId } : {}) });
      } else if (mode === "release") {
        if (!confirmed) { setError("Confirmez la disponibilité physique."); return; }
        result = await releaseCancelledOrdreVin({ ordreMontageId: selected.id, physicalAvailabilityConfirmed: true });
      } else return;
      if (!result.success) { setError(result.error ?? "Action refusée."); return; }
      toast.success(mode === "cancel" ? "Ordre annulé." : mode === "replace" ? "Ordre de remplacement créé." : "VIN libéré.");
      setMode(null); setSelected(null);
      await refreshAfterSuccess();
    } catch { setError("Action impossible. Réessayez."); }
    finally { setBusy(false); }
  }

  return <section className="space-y-6">
    <Card><CardHeader><CardTitle>Annuler un ordre actif</CardTitle></CardHeader><CardContent className="space-y-3">
      {activeOrders.length === 0 ? <p>Aucun ordre éligible.</p> : activeOrders.map(order =>
        <div key={order.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <div><p className="font-medium">{label(order.model)} · VIN {label(order.vin)}</p><p className="text-xs text-slate-600">{order.id} · {order.ordreMontageFlag}</p></div>
          <Button type="button" variant="destructive" onClick={() => open("cancel", order)}>Annuler l’ordre</Button>
        </div>)}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Ordres annulés</CardTitle></CardHeader><CardContent className="space-y-4">
      {loading ? <p>Chargement…</p> : listError ? <div role="alert">{listError} <Button variant="outline" onClick={() => void loadCancelled(page)}>Réessayer</Button></div> :
        orders.length === 0 ? <p>Aucun ordre annulé sur cette page.</p> : orders.map(order =>
          <div key={order.id} className="space-y-3 rounded-lg border bg-white p-4">
            <div><p className="font-semibold">{label(order.vehicleModelNameSnapshot)} · VIN {label(order.vinSnapshot)}</p>
              <p className="text-xs text-slate-600">Ordre {order.id} · Commande {order.commandeId} · Véhicule {order.voitureId}</p>
              <p>Annulé le {date(order.cancelledAt)} par {order.cancelledBy ? label([order.cancelledBy.firstName, order.cancelledBy.lastName].filter(Boolean).join(" ")) : "Non renseigné"}</p>
              <p>Motif : {label(order.cancellationReason)}</p>
              <p>Composition : {order.partListVersion ? `Version ${order.partListVersion.version}` : "Aucune"}</p>
              <p>Régularisation : {order.regularization.state === "SANS_RESERVATION" ? "Aucune réservation" : order.regularization.state === "COMPLETE" ? "Complète" : "En attente"} · {order.regularization.remainingQuantity} pièce(s) restant à régulariser</p>
              <p>Remplacement direct : {order.replacementOrdreMontageId ?? "Aucun"}</p>
            </div>
            <details><summary className="cursor-pointer font-medium">Détail des pièces</summary>
              {order.reservations.length === 0 ? <p>Aucune réservation.</p> : order.reservations.map(row =>
                <div key={row.id} className="mt-2 rounded border p-2">
                  <p>{row.pieceReference.partCode} — {row.pieceReference.name}</p>
                  <p>Réservées {row.quantity} · Libérées {row.releasedQuantity} · Consommées {row.consumedQuantity} · Restantes {row.remainingQuantity}</p>
                  {row.allocations.map(allocation => <p key={allocation.id} className="text-sm">Allocation {allocation.status === "CANCELLED" ? "annulée avant remise" : allocation.status === "RETURNED" ? "retournée physiquement" : allocation.status === "CONSUMED" ? "consommée" : allocation.status === "REGULARIZED" ? "régularisée" : "active"} · Quantité {allocation.quantity} · Restante {allocation.remainingQuantity}</p>)}
                  {row.handoffs.map(handoff => <p key={handoff.id} className="text-sm">Remise : {handoff.status} · {handoff.quantity}</p>)}
                </div>)}
            </details>
            <div className="flex flex-wrap gap-2">
              {order.canOfferReplacement && <Button variant="outline" onClick={() => open("replace", order)}>Créer un remplacement</Button>}
              {order.canOfferVinRelease && <Button variant="outline" onClick={() => open("release", order)}>Libérer le VIN</Button>}
              <Button variant="outline" onClick={() => open("chain", order)}>Voir la chaîne</Button>
            </div>
          </div>)}
      <div className="flex gap-3"><Button variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Précédent</Button><span>Page {page}</span><Button variant="outline" disabled={loading || orders.length < 50} onClick={() => setPage(page + 1)}>Suivant</Button></div>
    </CardContent></Card>
    <Dialog open={mode !== null} onOpenChange={open => { if (!open && !busy) setMode(null); }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{mode === "cancel" ? "Annuler l’ordre" : mode === "replace" ? "Créer un remplacement" : mode === "release" ? "Libérer le VIN" : "Chaîne des remplacements"}</DialogTitle></DialogHeader>
      {selected && <p className="text-sm">Ordre : {selected.id} · VIN : {"vinSnapshot" in selected ? label(selected.vinSnapshot) : label(selected.vin)} · Modèle : {"vehicleModelNameSnapshot" in selected ? label(selected.vehicleModelNameSnapshot) : label(selected.model)} · Statut : {"status" in selected ? selected.status : selected.ordreMontageFlag}</p>}
      {mode === "cancel" && <><p>L’ordre et son montage seront annulés. Les opérations normales s’arrêtent. Les pièces déjà remises peuvent nécessiter une régularisation. Le VIN restera occupé.</p><label className="grid gap-1">Motif obligatoire<textarea className="rounded border p-2" value={reason} onChange={e => setReason(e.target.value)} required /></label></>}
      {mode === "replace" && (optionsLoading ? <p>Chargement des choix…</p> : options && <div className="space-y-3">
        <p>Commande et véhicule conservés. Modèle de la commande : <strong>{options.modelName}</strong>. Modèle historique : {label(options.historicalModelName)}.</p>
        {!options.historicalChangeAllowed && <p className="text-red-700">Historique insuffisant pour remettre le modèle du véhicule en accord avec la commande.</p>}
        {"regularization" in (selected ?? {}) && (selected as Cancelled).regularization.state === "EN_ATTENTE" && <p className="text-amber-800">Les anciennes pièces restent à régulariser. La création est possible ; le démarrage attendra leur régularisation.</p>}
        <label className="grid gap-1">VIN<select className="rounded border p-2" value={vinId} onChange={e => setVinId(e.target.value)}><option value="">Choisir explicitement</option>{options.canKeepVin && <option value={options.currentVin.id}>Conserver {options.currentVin.label}</option>}{options.vins.map(vin => <option key={vin.id} value={vin.id}>{vin.chassisNumber}</option>)}</select></label>
        {vinId && vinId !== options.currentVin.id && <p>L’ancien VIN restera occupé jusqu’à sa libération explicite.</p>}
        <label className="grid gap-1">Composition<select className="rounded border p-2" value={versionId} onChange={e => setVersionId(e.target.value)}><option value="">Sans composition</option>{options.versions.map(version => <option key={version.id} value={version.id}>Version {version.version}{version.id === options.previousVersionId ? " (précédente)" : ""}</option>)}</select></label>
        {!versionId && <p className="text-amber-800">Sans composition, la réservation et le démarrage resteront bloqués.</p>}
      </div>)}
      {mode === "release" && <><p>Le VIN historique restera visible dans l’ordre. Sa libération permettra de le réattribuer.</p><label className="flex gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />Je confirme que ce numéro de châssis est physiquement disponible et peut être réattribué à un autre ordre de montage.</label></>}
      {mode === "chain" && (optionsLoading ? <p>Chargement…</p> : <ol className="space-y-2">{chain.map((item, index) => <li key={item.id} className="rounded border p-2">{index + 1}. Ordre {item.id} · {item.status} · VIN {label(item.vinSnapshot)} · {label(item.vehicleModelNameSnapshot)} · Annulation {date(item.cancelledAt)} · {label(item.cancellationReason)} · Régularisation {item.regularization.state} · Précédent {item.replacesOrdreMontageId ?? "Aucun"} · Suivant {item.replacementOrdreMontageId ?? "Aucun"}</li>)}</ol>)}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {mode !== "chain" && <Button disabled={busy || (mode === "release" && !confirmed) || (mode === "replace" && (!options || !vinId || !options.historicalChangeAllowed)) || (mode === "cancel" && !reason.trim())} onClick={() => void submit()}>{busy ? "Traitement…" : "Confirmer"}</Button>}
    </DialogContent></Dialog>
  </section>;
}
