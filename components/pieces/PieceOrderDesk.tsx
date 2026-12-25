"use client";

import { useCallback, useEffect, useState } from "react";
import { getPieceStockAvailability } from "@/lib/actions/piece-stock-availability";
import { getPieceOrderDetails, listPieceOrders } from "@/lib/actions/piece-operations-read";
import { reservePiecesForOrder } from "@/lib/actions/piece-reservation";
import { requestPieceRelease } from "@/lib/actions/piece-release-request";
import { executePieceRelease } from "@/lib/actions/piece-release-execution";
import { cancelPieceConsumption } from "@/lib/actions/piece-consumption-declaration";
import { validatePieceConsumption } from "@/lib/actions/piece-consumption-validation";

type OrderList = Extract<Awaited<ReturnType<typeof listPieceOrders>>, { success: true }>["data"];
type Detail = Extract<Awaited<ReturnType<typeof getPieceOrderDetails>>, { success: true }>["data"];
type Stock = Extract<Awaited<ReturnType<typeof getPieceStockAvailability>>, { success: true }>["data"];
type Reservation = Detail["reservations"][number];
type Release = Reservation["releaseRequests"][number];

const button = "rounded-lg bg-indigo-700 px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50";
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const date = (value: Date | string | null) => value ? new Date(value).toLocaleString("fr-FR") : "Non renseignée";
const person = (value: { firstName: string | null; lastName: string | null } | null) =>
  value ? [value.firstName, value.lastName].filter(Boolean).join(" ") || "Nom absent" : "Non renseigné";
const integer = (value: string) => value.trim() === "" ? NaN : Number(value);

function ReleaseForm({ reservation, release, busy, submit }: {
  reservation: Reservation; release: Release; busy: boolean;
  submit: (input: { releaseRequestId: string; physicalAvailabilityConfirmed: true;
    unallocatedQuantity: number; allocations: { allocationId: string; quantity: number }[] }) => Promise<void>;
}) {
  const [unallocated, setUnallocated] = useState("0");
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const available = reservation.allocations.filter((a) => a.status === "ACTIVE" && a.releasable > 0);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const free = integer(unallocated);
    const allocations = available.map((allocation) => ({ allocationId: allocation.id,
      quantity: integer(selected[allocation.id] ?? "0") }));
    if (!Number.isSafeInteger(free) || free < 0 || free > reservation.unallocated ||
      allocations.some((line) => !Number.isSafeInteger(line.quantity) || line.quantity < 0 ||
        line.quantity > available.find((a) => a.id === line.allocationId)!.releasable) ||
      free + allocations.reduce((sum, line) => sum + line.quantity, 0) !== release.quantity || !confirmed) {
      setError("Répartissez exactement la quantité demandée et confirmez la vérification physique.");
      return;
    }
    setError("");
    void submit({ releaseRequestId: release.id, physicalAvailabilityConfirmed: true,
      unallocatedQuantity: free, allocations: allocations.filter((line) => line.quantity > 0) });
  }

  return <form onSubmit={handleSubmit} className="mt-3 space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
    <p className="font-medium">Exécuter la demande : {release.quantity} pièce(s)</p>
    <label className="block text-sm">Part réservée non allouée (maximum {reservation.unallocated})
      <input className={input} type="number" min="0" max={Math.min(release.quantity, reservation.unallocated)} step="1" value={unallocated} onChange={(event) => setUnallocated(event.target.value)} />
    </label>
    {available.map((allocation) => <label key={allocation.id} className="block rounded-lg border bg-white p-3 text-sm">
      <span className="block font-medium">Lot {allocation.sparePart.partCode} · emplacement {[allocation.sparePart.Storage?.storageNumber, allocation.sparePart.Storage?.porte_Number, allocation.sparePart.Storage?.rayon, allocation.sparePart.Storage?.etage, allocation.sparePart.Storage?.caseNumber].filter(Boolean).join(" / ") || "non renseigné"}</span>
      <span className="block text-slate-600">{allocation.hasHandoff ? "Retour physique après remise" : "Annulation avant remise"} · reste {allocation.remaining} · consommation en attente {allocation.pendingConsumption} · libérable {allocation.releasable}</span>
      <input aria-label={`Quantité à libérer pour le lot ${allocation.sparePart.partCode}`} className={input} type="number" min="0" max={Math.min(release.quantity, allocation.releasable)} step="1" value={selected[allocation.id] ?? "0"} onChange={(event) => setSelected((previous) => ({ ...previous, [allocation.id]: event.target.value }))} />
    </label>)}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />J'ai vérifié physiquement les pièces et les lots sélectionnés.</label>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <button className={button} type="submit" disabled={busy}>Confirmer la libération</button>
  </form>;
}

export default function PieceOrderDesk({ role }: { role: "magasinier" | "chefusine" }) {
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<OrderList | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [stock, setStock] = useState<Stock | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [releaseQuantity, setReleaseQuantity] = useState<Record<string, string>>({});
  const [releaseReason, setReleaseReason] = useState<Record<string, string>>({});
  const [cancelReason, setCancelReason] = useState<Record<string, string>>({});

  const loadList = useCallback(async (requestedPage: number) => {
    setLoading(true); setError("");
    try {
      const result = await listPieceOrders(requestedPage);
      if (result.success) setOrders(result.data);
      else { setOrders(null); setError(result.error); }
    } catch { setOrders(null); setError("Liste des ordres indisponible."); }
    finally { setLoading(false); }
  }, []);

  const loadDetails = useCallback(async (orderId: string) => {
    setDetailLoading(true); setError("");
    try {
      const result = await getPieceOrderDetails(orderId);
      if (!result.success) { setDetail(null); setError(result.error); return; }
      setDetail(result.data);
      if (result.data.order.status !== "ANNULE") {
        const availability = await getPieceStockAvailability(orderId);
        setStock(availability.success ? availability.data : null);
        if (!availability.success) setError(availability.error);
      } else setStock(null);
    } catch { setDetail(null); setStock(null); setError("Détail de l'ordre indisponible."); }
    finally { setDetailLoading(false); }
  }, []);

  useEffect(() => { void loadList(page); }, [page, loadList]);
  useEffect(() => { if (selectedId) void loadDetails(selectedId); }, [selectedId, loadDetails]);

  async function perform(run: () => Promise<{ success: boolean; error?: string }>, success: string) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await run();
      if (!result.success) { setError(result.error ?? "Action refusée."); return; }
      setMessage(success);
      await Promise.all([loadList(page), selectedId ? loadDetails(selectedId) : Promise.resolve()]);
    } catch { setError("Action impossible. Réessayez après actualisation."); }
    finally { setBusy(false); }
  }

  const items = orders ? [...orders.normal, ...orders.cancelled] : [];
  const canReserve = detail?.order.status === "CREER" || detail?.order.status === "VALIDE";
  const lines = stock?.order?.lines ?? [];

  return <section className="mx-auto max-w-7xl space-y-5 rounded-2xl border bg-white p-5 shadow-sm" aria-labelledby={`piece-desk-${role}`}>
    <div><h2 id={`piece-desk-${role}`} className="text-xl font-semibold text-slate-900">{role === "magasinier" ? "Gestion des réservations et remises" : "Pilotage des pièces par ordre"}</h2>
      <p className="text-sm text-slate-600">Les soldes affichés sont indicatifs. Chaque opération est revérifiée par le serveur.</p></div>
    {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">{message}</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Précédent</button><span className="p-2 text-sm">Page {page}</span><button type="button" className={button} disabled={loading || items.length < 50} onClick={() => setPage(page + 1)}>Suivant</button></div>
    {loading ? <p>Chargement des ordres…</p> : !orders ? <button className={button} type="button" onClick={() => void loadList(page)}>Réessayer</button> : <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        {(["normal", "cancelled"] as const).map((group) => <div key={group} className="rounded-xl border p-3">
          <h3 className="font-semibold">{group === "normal" ? "Ordres en cours" : "Ordres annulés à régulariser ou régularisés"}</h3>
          {!orders[group].length && <p className="mt-2 text-sm text-slate-600">Aucun ordre sur cette page.</p>}
          {orders[group].map((order) => <button type="button" key={order.id} onClick={() => setSelectedId(order.id)} aria-pressed={selectedId === order.id} className={`mt-2 block w-full rounded-lg border p-3 text-left text-sm ${selectedId === order.id ? "border-indigo-500 bg-indigo-50" : "bg-white"}`}>
            <strong>{order.model ?? "Modèle absent"} · VIN {order.vin}</strong><span className="block">{order.status} · solde {order.remaining} · demandes en attente {order.pendingReleases} · consommations en attente {order.pendingConsumption}</span>
            {group === "cancelled" && <span className="block font-medium">{order.needsRegularization ? "Régularisation en cours" : "Pièces régularisées"}</span>}
            {(!order.vinIsSnapshot || !order.modelIsSnapshot) && <span className="block text-amber-800">VIN ou modèle actuel affiché : historique non confirmé.</span>}
          </button>)}
        </div>)}
      </div>
      <div>{detailLoading ? <p>Chargement du détail…</p> : detail ? <div className="space-y-5 rounded-xl border bg-slate-50 p-4">
        <div><h3 className="text-lg font-semibold">{detail.order.model ?? "Modèle absent"} · VIN {detail.order.vin}</h3><p className="text-sm">Ordre {detail.order.id} · {detail.order.status} · composition {detail.order.composition ? `version ${detail.order.composition.version}` : "absente"}</p>
          {(!detail.order.vinIsSnapshot || !detail.order.modelIsSnapshot) && <p className="text-sm text-amber-800">Une valeur actuelle remplace un snapshot historique absent.</p>}</div>
        {lines.length > 0 && <div className="overflow-x-auto"><h4 className="font-semibold">Besoins et disponibilité</h4><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Référence</th><th className="p-2">Besoin</th><th className="p-2">Consommé</th><th className="p-2">Réservé</th><th className="p-2">Disponible</th><th className="p-2">Manque</th></tr></thead><tbody>{lines.map((line) => { const ref = stock?.references.find((item) => item.id === line.pieceReferenceId); return <tr key={line.pieceReferenceId} className="border-t"><td className="p-2">{ref?.partCode ?? line.pieceReferenceId}</td><td className="p-2">{line.required}</td><td className="p-2">{line.consumedForOrder}</td><td className="p-2">{line.reservedForOrder}</td><td className="p-2">{line.availableToCompleteOrder}</td><td className="p-2">{line.missing}</td></tr>; })}</tbody></table></div>}
        {detail.order.status !== "ANNULE" && !stock && <p className="text-sm text-amber-800">Disponibilité non calculable. Vérifiez la composition de l'ordre.</p>}
        {role === "magasinier" && canReserve && <div className="space-y-2"><button type="button" className={button} disabled={busy || !lines.length || lines.some((line) => line.missing > 0)} onClick={() => void perform(() => reservePiecesForOrder(detail.order.id), "Réservation enregistrée.")}>Réserver toutes les pièces nécessaires</button>
          {lines.some((line) => line.missing > 0) && <p className="text-sm text-amber-800">Réservation impossible : des références manquent.</p>}
          <p className="text-sm">Après réservation, choisissez l'équipe et les lots dans la section de remise ci-dessous.</p></div>}
        {detail.order.status === "ANNULE" && <p className="rounded-lg bg-amber-100 p-2 text-sm">Ordre annulé : seules les opérations de régularisation restent proposées.</p>}
        {!detail.reservations.length && <p>Aucune réservation pour cet ordre.</p>}
        {detail.reservations.map((reservation) => <article key={reservation.id} className="space-y-3 rounded-xl border bg-white p-4 text-sm">
          <div><h4 className="font-semibold">{reservation.pieceReference.partCode} · {reservation.pieceReference.name}</h4><p>Statut {reservation.status} · initial {reservation.quantity} · libéré {reservation.releasedQuantity} · consommé {reservation.consumedQuantity} · restant {reservation.remaining}</p><p>Libération PENDING {reservation.pendingRelease} · consommation PENDING {reservation.pendingConsumption} · encore engageable {reservation.engageable}</p></div>
          {reservation.handoffs.map((handoff) => <p key={handoff.id} className="rounded bg-indigo-50 p-2">Remise de {handoff.quantity} · {handoff.status === "RECUE" ? "réception confirmée" : "réception en attente"} · remise le {date(handoff.deliveredAt)} · réception le {date(handoff.receivedAt)}</p>)}
          <details><summary className="cursor-pointer font-medium">Allocations physiques ({reservation.allocations.length})</summary>{reservation.allocations.map((allocation) => <p key={allocation.id} className="mt-2 rounded border p-2">Lot {allocation.sparePart.partCode} · emplacement {allocation.sparePart.Storage?.storageNumber ?? "absent"} · initial {allocation.quantity} · annulé {allocation.cancelledQuantity} · retourné {allocation.returnedQuantity} · consommé {allocation.consumedQuantity} · restant {allocation.remaining}</p>)}</details>
          {role === "chefusine" && reservation.status === "ACTIVE" && reservation.engageable > 0 && <form className="space-y-2 rounded-lg border p-3" onSubmit={(event) => { event.preventDefault(); const quantity = integer(releaseQuantity[reservation.id] ?? ""); const reason = releaseReason[reservation.id]?.trim() ?? ""; if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > reservation.engageable || !reason) { setError("Quantité ou motif de libération invalide."); return; } void perform(() => requestPieceRelease({ reservationId: reservation.id, quantity, reason }), "Demande enregistrée : en attente d'exécution par le magasinier."); }}>
            <h5 className="font-medium">Demander une libération</h5><label className="block">Quantité (maximum {reservation.engageable})<input className={input} type="number" min="1" max={reservation.engageable} step="1" required value={releaseQuantity[reservation.id] ?? ""} onChange={(event) => setReleaseQuantity((previous) => ({ ...previous, [reservation.id]: event.target.value }))} /></label><label className="block">Motif<textarea className={input} required value={releaseReason[reservation.id] ?? ""} onChange={(event) => setReleaseReason((previous) => ({ ...previous, [reservation.id]: event.target.value }))} /></label><button className={button} disabled={busy}>Envoyer la demande</button>
          </form>}
          <details open={reservation.releaseRequests.some((request) => request.status === "PENDING")}><summary className="cursor-pointer font-medium">Demandes de libération ({reservation.releaseRequests.length})</summary>{reservation.releaseRequests.map((request) => <div key={request.id} className="mt-2 rounded-lg border p-2"><p>{request.status} · {request.quantity} pièce(s) · demandé par {person(request.requestedBy)} le {date(request.requestedAt)}</p><p>Motif : {request.reason} · exécuté par {person(request.executedBy)} le {date(request.executedAt)}</p>
            {role === "magasinier" && request.status === "PENDING" && reservation.status === "ACTIVE" && <ReleaseForm key={request.id} reservation={reservation} release={request} busy={busy} submit={(input) => perform(() => executePieceRelease(input), "Libération exécutée et historisée.")} />}</div>)}</details>
          <details open={reservation.consumptionDeclarations.some((declaration) => declaration.status === "PENDING")}><summary className="cursor-pointer font-medium">Déclarations de consommation ({reservation.consumptionDeclarations.length})</summary>{reservation.consumptionDeclarations.map((declaration) => <div key={declaration.id} className="mt-2 space-y-1 rounded-lg border p-2"><p>{declaration.status} · {declaration.quantity} pièce(s) · déclarées par {person(declaration.declaredBy)} le {date(declaration.declaredAt)}</p><p>Lignes : {declaration.lines.map((line) => `${line.allocationId} (${line.quantity})`).join(", ")}</p><p>Validation : {person(declaration.validatedBy)} · {date(declaration.validatedAt)}. Annulation : {person(declaration.cancelledBy)} · {date(declaration.cancelledAt)}. Motif : {declaration.cancellationReason ?? "aucun"}</p>
            {role === "chefusine" && declaration.status === "PENDING" && <div className="space-y-2"><button type="button" className={button} disabled={busy} onClick={() => { if (window.confirm("Valider cette consommation ? Le stock comptable diminuera.")) void perform(() => validatePieceConsumption({ declarationId: declaration.id }), "Consommation validée : stock comptable actualisé."); }}>Valider la consommation</button><form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); const reason = cancelReason[declaration.id]?.trim() ?? ""; if (!reason) { setError("Motif d'annulation obligatoire."); return; } void perform(() => cancelPieceConsumption({ declarationId: declaration.id, reason }), "Déclaration annulée et conservée dans l'historique."); }}><input aria-label="Motif d'annulation" className={input} required value={cancelReason[declaration.id] ?? ""} onChange={(event) => setCancelReason((previous) => ({ ...previous, [declaration.id]: event.target.value }))} placeholder="Motif d'annulation" /><button className={button} disabled={busy}>Annuler la déclaration</button></form></div>}</div>)}</details>
          <details><summary className="cursor-pointer font-medium">Historique des mouvements ({reservation.movements.length})</summary>{reservation.movements.map((movement) => <p key={movement.id} className="mt-2 rounded-lg border p-2">{movement.type} · {movement.quantity} pièce(s) · {person(movement.actor)} · {date(movement.occurredAt)} · motif {movement.reason ?? "non renseigné"} · demande {movement.releaseRequestId ?? "aucune"} · déclaration {movement.consumptionDeclarationId ?? "aucune"} · allocations {movement.allocations.map((line) => `${line.allocationId} (${line.quantity})`).join(", ") || "aucune"}</p>)}</details>
        </article>)}
      </div> : <p className="rounded-xl border p-4 text-sm text-slate-600">Sélectionnez un ordre pour consulter ses pièces et ses opérations.</p>}</div>
    </div>}
  </section>;
}
