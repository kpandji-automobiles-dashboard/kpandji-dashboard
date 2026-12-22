"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { acceptModelPartListProposal, rejectModelPartListProposal } from "@/lib/actions/model-part-list-proposal";

export type ProposalView = {
  id: string; status: string; createdAt: string; decidedAt: string | null; rejectionReason: string | null;
  submittedBy: { id: string; firstName: string; lastName: string };
  decidedBy: { id: string; firstName: string; lastName: string } | null;
  targets: { id: string; voitureModel: { id: string; model: string };
    baseVersion: { id: string; version: number } | null;
    publishedVersion: { id: string; version: number } | null;
    lines: { operation: string; quantity: number | null; pieceReference: { id: string; partCode: string; name: string } }[] }[];
};

const labels: Record<string, string> = { EN_ATTENTE_VALIDATION: "En attente de validation", ACCEPTEE: "Acceptée", REFUSEE: "Refusée" };

export default function CompositionProposalsClient({ proposals, canDecide }: { proposals: ProposalView[]; canDecide: boolean }) {
  const router = useRouter();
  const busyRef = useRef(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [handled, setHandled] = useState<string[]>([]);
  async function decide(proposalId: string, action: "accept" | "reject") {
    if (busyRef.current || handled.includes(proposalId)) return;
    const reason = reasons[proposalId]?.trim() ?? "";
    if (action === "reject" && !reason) { setMessages((current) => ({ ...current, [proposalId]: "Indiquez un motif de refus." })); return; }
    busyRef.current = true; setBusyId(proposalId);
    try {
      const result = action === "accept" ? await acceptModelPartListProposal({ proposalId })
        : await rejectModelPartListProposal({ proposalId, rejectionReason: reason });
      if (!result.success) { setMessages((current) => ({ ...current, [proposalId]: result.error })); return; }
      setMessages((current) => ({ ...current, [proposalId]: action === "accept" && "published" in result
        ? "Proposition acceptée. Versions publiées : " + result.published.map((item) => item.version).join(", ") : "Proposition refusée." }));
      setHandled((current) => [...current, proposalId]);
      router.refresh();
    } catch { setMessages((current) => ({ ...current, [proposalId]: "Décision impossible." })); }
    finally { busyRef.current = false; setBusyId(null); }
  }
  const visible = proposals.filter((proposal) => filter === "ALL" || proposal.status === filter);
  return <main className="mx-auto max-w-6xl space-y-5 p-6 text-slate-800"><h1 className="text-2xl font-semibold">{canDecide ? "Validation des propositions de compositions" : "Mes propositions de compositions"}</h1>
    <select aria-label="Filtrer par statut" value={filter} onChange={(event) => setFilter(event.target.value)} className="rounded border p-2">
      <option value="ALL">Toutes</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
    {!visible.length && <p>Aucune proposition pour ce filtre.</p>}
    {visible.map((proposal) => <section key={proposal.id} className="rounded-xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap justify-between gap-2"><strong>{labels[proposal.status] ?? proposal.status}</strong><span>{new Date(proposal.createdAt).toLocaleString("fr-FR")}</span></div>
      {canDecide && <p>Auteur : {proposal.submittedBy.firstName} {proposal.submittedBy.lastName}</p>}
      {proposal.targets.map((target) => <div key={target.id} className="mt-4 rounded border p-3"><h2 className="font-semibold">{target.voitureModel.model}</h2>
        <p className="text-sm">Version de base : {target.baseVersion?.version ?? "Aucune"} · Version publiée : {target.publishedVersion?.version ?? "Aucune"}</p>
        <div className="mt-2 grid grid-cols-4 gap-2 text-sm font-semibold"><span>Référence</span><span>Pièce</span><span>Quantité</span><span>Modèles visés</span></div>
        {target.lines.map((line) => <div key={line.pieceReference.id} className="grid grid-cols-4 gap-2 border-t py-1 text-sm">
          <span>{line.pieceReference.partCode} · {line.operation}</span><span>{line.pieceReference.name}</span><span>{line.operation === "RETRAIT" ? "Retrait" : line.quantity}</span><span>{target.voitureModel.model}</span></div>)}
      </div>)}
      {proposal.decidedBy && <p className="mt-3 text-sm">Décision : {proposal.decidedBy.firstName} {proposal.decidedBy.lastName} · {proposal.decidedAt ? new Date(proposal.decidedAt).toLocaleString("fr-FR") : "Date absente"}</p>}
      {proposal.rejectionReason && <p className="mt-2 text-sm text-red-700">Motif : {proposal.rejectionReason}</p>}
      {canDecide && proposal.status === "EN_ATTENTE_VALIDATION" && !handled.includes(proposal.id) && <div className="mt-4 space-y-2 border-t pt-4">
        <p className="text-sm">L'acceptation publie tous les modèles et toutes les modifications de cette proposition.</p>
        <textarea aria-label="Motif de refus" value={reasons[proposal.id] ?? ""} onChange={(event) => setReasons((current) => ({ ...current, [proposal.id]: event.target.value }))} placeholder="Motif de refus obligatoire" className="w-full rounded border p-2" />
        <div className="flex gap-2"><button type="button" disabled={busyId !== null} onClick={() => decide(proposal.id, "accept")} className="rounded bg-green-700 px-3 py-2 text-white disabled:opacity-50">Accepter la proposition</button>
          <button type="button" disabled={busyId !== null} onClick={() => decide(proposal.id, "reject")} className="rounded bg-red-700 px-3 py-2 text-white disabled:opacity-50">Refuser la proposition</button></div>
      </div>}
      {messages[proposal.id] && <p role="status" className="mt-2 text-sm">{messages[proposal.id]}</p>}
    </section>)}
  </main>;
}
