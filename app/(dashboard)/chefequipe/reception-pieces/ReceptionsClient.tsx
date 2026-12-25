"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { confirmPieceReceipt } from "@/lib/actions/piece-handoff";
import { getMyTeamPieceDetails } from "@/lib/actions/piece-operations-read";
import { declarePieceConsumption } from "@/lib/actions/piece-consumption-declaration";

type Row = { id: string; orderId: string; quantity: number; status: string; team: string; code: string; name: string; chassis: string };
type Detail = Extract<Awaited<ReturnType<typeof getMyTeamPieceDetails>>, { success: true }>["data"];
const inputClass = "w-full rounded-lg border border-slate-300 px-3 py-2";

function DeclarationForm({ detail, reservation, busy, submit }: {
  detail: Detail; reservation: Detail["reservations"][number]; busy: boolean;
  submit: (reservationId: string, lines: { allocationId: string; quantity: number }[]) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const handoff = detail.handoffs.find((row) => row.reservationId === reservation.id && row.status === "RECUE");
  const allocations = detail.allocations.filter((row) => row.reservationId === reservation.id && row.equipeId === handoff?.equipeId && row.declarable > 0);
  if (!handoff || allocations.length === 0 || reservation.engageable <= 0) return null;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const lines = allocations.map((allocation) => ({ allocationId: allocation.id,
      quantity: values[allocation.id]?.trim() ? Number(values[allocation.id]) : 0 }))
      .filter((line) => line.quantity !== 0);
    if (!lines.length || lines.some((line) => !Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
      line.quantity > allocations.find((allocation) => allocation.id === line.allocationId)!.declarable) ||
      lines.reduce((sum, line) => sum + line.quantity, 0) > reservation.engageable) {
      setError("Saisissez des quantités entières positives, au plus égales aux soldes déclarables.");
      return;
    }
    setError("");
    void submit(reservation.id, lines);
  }

  return <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
    <h3 className="font-semibold">Déclarer la consommation : {reservation.reference.partCode}</h3>
    <p className="text-sm">Solde de la réservation encore engageable : {reservation.engageable}. La déclaration attendra la validation du chef d'usine avant toute diminution du stock comptable.</p>
    {allocations.map((allocation) => <label className="block text-sm" key={allocation.id}>Lot {allocation.sparePart.partCode} · déjà consommé {allocation.consumedQuantity} · restant {allocation.remaining} · déclaré en attente {allocation.pendingConsumption} · déclarable {allocation.declarable}
      <input type="number" min="0" max={allocation.declarable} step="1" className={inputClass} value={values[allocation.id] ?? ""} onChange={(event) => setValues((previous) => ({ ...previous, [allocation.id]: event.target.value }))} placeholder="0" />
    </label>)}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <button type="submit" disabled={busy} className="rounded-lg bg-indigo-700 px-3 py-2 text-white disabled:opacity-50">Envoyer la déclaration</button>
  </form>;
}

export default function ReceptionsClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [details, setDetails] = useState<Detail[]>([]);
  const [loading, setLoading] = useState(true);
  const orderIds = Array.from(new Set(rows.map((row) => row.orderId)));

  const reload = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const results = await Promise.all(orderIds.map((orderId) => getMyTeamPieceDetails(orderId)));
      setDetails(results.filter((result): result is Extract<typeof result, { success: true }> => result.success).map((result) => result.data));
      const failure = results.find((result) => !result.success);
      if (failure && !failure.success) setError(failure.error);
    } catch { setError("Lecture des pièces de l'équipe indisponible."); }
    finally { setLoading(false); }
  }, [rows.map((row) => row.orderId).join("|")]);

  useEffect(() => { void reload(); }, [reload]);
  async function confirm(id: string) {
    setBusy(id); setMessage("");
    try {
      const result = await confirmPieceReceipt(id);
      setMessage(result.success ? "Réception confirmée." : result.error);
      if (result.success) { router.refresh(); await reload(); }
    } catch { setMessage("Confirmation impossible."); }
    finally { setBusy(null); }
  }
  async function declare(reservationId: string, lines: { allocationId: string; quantity: number }[]) {
    if (busy) return;
    setBusy(reservationId); setMessage(""); setError("");
    try {
      const result = await declarePieceConsumption({ reservationId, lines });
      if (!result.success) { setError(result.error); return; }
      setMessage("Déclaration enregistrée. Validation du chef d'usine en attente.");
      await reload();
    } catch { setError("Déclaration impossible."); }
    finally { setBusy(null); }
  }
  return <main className="mx-auto max-w-5xl space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Réception des pièces</h1>
    {message && <p role="status" className="rounded border bg-white p-3">{message}</p>}
    {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
    {!rows.length && <p>Aucune remise destinée à tes équipes.</p>}
    {rows.map((row) => <article key={row.id} className="rounded-xl border bg-white p-4 shadow-sm">
      <h2 className="font-semibold">{row.code} · {row.name}</h2>
      <p>{row.team} · Châssis : {row.chassis} · Quantité : {row.quantity}</p>
      {row.status === "RECUE" ? <p className="mt-2 text-emerald-700">Réception confirmée</p>
        : <button type="button" disabled={busy !== null} onClick={() => void confirm(row.id)} className="mt-3 rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50">Confirmer la réception</button>}
    </article>)}
    {loading ? <p>Chargement des consommations…</p> : details.map((detail) => <section key={detail.order.id} className="space-y-4 rounded-xl border bg-white p-4">
      <h2 className="text-lg font-semibold">Ordre {detail.order.id} · VIN {detail.order.vin} · {detail.order.status}</h2>
      {(!detail.order.vinIsSnapshot || !detail.order.modelIsSnapshot) && <p className="text-sm text-amber-800">VIN ou modèle actuel affiché : historique non confirmé.</p>}
      {detail.reservations.map((reservation) => <div key={reservation.id} className="space-y-2"><p className="font-medium">{reservation.reference.partCode} · {reservation.reference.name} · restant {reservation.remaining} · libération en attente {reservation.pendingRelease} · consommation en attente {reservation.pendingConsumption}</p>
        <DeclarationForm detail={detail} reservation={reservation} busy={busy !== null} submit={declare} />
      </div>)}
      <details><summary className="cursor-pointer font-medium">Historique des déclarations ({detail.declarations.length})</summary>
        {detail.declarations.map((declaration) => <p key={declaration.id} className="mt-2 rounded-lg border p-2 text-sm">{declaration.status} · {declaration.quantity} pièce(s) · déclarée le {new Date(declaration.declaredAt).toLocaleString("fr-FR")} · validée le {declaration.validatedAt ? new Date(declaration.validatedAt).toLocaleString("fr-FR") : "en attente"} · motif d'annulation : {declaration.cancellationReason ?? "aucun"}</p>)}
      </details>
    </section>)}
  </main>;
}
