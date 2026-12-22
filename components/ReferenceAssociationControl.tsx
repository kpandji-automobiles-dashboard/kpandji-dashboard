"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { associateSparePartsToExistingReference } from "@/lib/actions/associate-spare-parts";

export type AssociationReference = { id: string; partCode: string; name: string };

export default function ReferenceAssociationControl({
  sparePartId, partCode, pieceReferenceId, references, pendingCodes, available, onAssociated,
}: {
  sparePartId: string;
  partCode: string;
  pieceReferenceId: string | null;
  references: AssociationReference[];
  pendingCodes: string[];
  available: boolean;
  onAssociated?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const code = partCode.trim().toUpperCase();
  const matches = references.filter((reference) => reference.partCode.trim().toUpperCase() === code);

  if (pieceReferenceId) return <span>Référencée</span>;
  if (!available) return <span>Statut indisponible</span>;
  if (pendingCodes.includes(code)) return <span>En attente de validation</span>;
  if (matches.length > 1) return <span>Association impossible : correspondance ambiguë</span>;
  if (matches.length === 0) return <span>Aucune référence officielle</span>;

  const reference = matches[0];
  async function associate() {
    if (busy || !window.confirm(`Associer cette pièce à ${reference.partCode} — ${reference.name} ?`)) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await associateSparePartsToExistingReference({
        pieceReferenceId: reference.id,
        sparePartIds: [sparePartId],
      });
      if (!result.success) { setMessage(result.error); return; }
      setMessage("Pièce associée.");
      onAssociated?.();
      router.refresh();
    } catch {
      setMessage("Impossible d'associer la pièce.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="space-y-1 text-sm">
    <div>{reference.partCode} — {reference.name}</div>
    <button type="button" disabled={busy} onClick={associate} className="rounded border px-2 py-1 disabled:opacity-50">
      {busy ? "Association..." : "Associer à la référence existante"}
    </button>
    {message && <p role="status">{message}</p>}
  </div>;
}
