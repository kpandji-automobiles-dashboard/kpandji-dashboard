"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { deliverReservedPieces } from "@/lib/actions/piece-handoff";
import PieceOrderDesk from "@/components/pieces/PieceOrderDesk";

type Row = { id: string; quantity: number; code: string; name: string; chassis: string;
  teams: { id: string; nomEquipe: string }[];
  hasAllocations: boolean;
  handoff: { id: string; status: string; equipeId: string } | null };

export default function RemisesClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  async function deliver(reservationId: string, equipeId: string) {
    if (busy) return;
    setBusy(reservationId); setMessage("");
    try {
      const result = await deliverReservedPieces(reservationId, equipeId);
      setMessage(result.success ? "Remise enregistrée." : result.error);
      if (result.success) router.refresh();
    } catch { setMessage("Remise impossible."); }
    finally { setBusy(null); }
  }
  return <main className="mx-auto max-w-7xl space-y-5 p-6">
    <PieceOrderDesk key={rows.map((row) => row.handoff?.id ?? row.id).join("|")} role="magasinier" />
    <section className="space-y-3 rounded-2xl border bg-white p-5 shadow-sm">
    <h2 className="text-xl font-semibold">Remettre les pièces allouées</h2>
    <p className="text-sm text-slate-600">L'allocation sélectionne les lots physiques. La remise attend ensuite la confirmation du chef d'équipe.</p>
    <p className="text-sm text-slate-600">Choisissez ci-dessous l'équipe et les lots correspondant à sa réservation.</p>
    {message && <p role="status" className="rounded border bg-white p-3">{message}</p>}
    {!rows.length && <p>Aucune réservation active.</p>}
    {rows.map((row) => <article key={row.id} className="rounded-xl border bg-white p-4 shadow-sm">
      <h2 className="font-semibold">{row.code} · {row.name}</h2>
      <p>VIN : {row.chassis} · quantité initialement réservée : {row.quantity}</p>
        {!row.handoff && row.teams.map((team) => <Link key={team.id} href={`/magasinier/attributionpieces/${team.id}`} className="mr-3 mt-2 inline-block text-sm font-medium text-indigo-700 underline">Allouer des lots à {team.nomEquipe}</Link>)}
        {row.handoff ? <p className="mt-2 text-indigo-700">{row.handoff.status === "RECUE" ? "Réception confirmée" : "En attente de réception"}</p>
        : !row.hasAllocations ? <p className="mt-2 text-amber-800">Allouez d'abord les lots physiques à une équipe.</p>
        : row.teams.length ? <div className="mt-3 flex flex-wrap gap-2">{row.teams.map((team) => <button type="button" key={team.id} disabled={busy !== null} onClick={() => void deliver(row.id, team.id)} className="rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50">Remettre à {team.nomEquipe}</button>)}</div>
        : <p className="mt-2 text-amber-700">Aucune équipe avec chef désigné pour cet ordre.</p>}
    </article>)}
    </section>
  </main>;
}
