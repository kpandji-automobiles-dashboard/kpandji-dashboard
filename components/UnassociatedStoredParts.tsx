"use client";

import { useState } from "react";
import ReferenceAssociationControl, { type AssociationReference } from "@/components/ReferenceAssociationControl";

type Part = { id: string; partCode: string; partName: string; quantity: number };

export default function UnassociatedStoredParts({ parts, references, pendingCodes, available }: {
  parts: Part[];
  references: AssociationReference[];
  pendingCodes: string[];
  available: boolean;
}) {
  const [search, setSearch] = useState("");
  const visible = parts.filter((part) => `${part.partCode} ${part.partName}`.toLowerCase().includes(search.trim().toLowerCase()));
  if (!parts.length) return null;
  return <section className="mx-auto max-w-7xl space-y-3 rounded-xl border bg-white p-5">
    <h2 className="text-lg font-semibold">Pièces rangées sans référence officielle</h2>
    <p className="text-sm text-slate-600">Sélectionnez explicitement chaque pièce à associer. Aucune quantité ne sera modifiée.</p>
    <input aria-label="Rechercher une pièce non associée" value={search} onChange={(event) => setSearch(event.target.value)}
      placeholder="Code ou nom" className="rounded border px-3 py-2" />
    {!visible.length && <p>Aucune pièce trouvée.</p>}
    <div className="space-y-2">
      {visible.map((part) => <div key={part.id} className="flex flex-wrap items-center justify-between gap-3 rounded border p-3">
        <div><strong>{part.partCode}</strong> · {part.partName} · Qté {part.quantity}<div className="text-xs text-slate-500">{part.id}</div></div>
        <ReferenceAssociationControl sparePartId={part.id} partCode={part.partCode} pieceReferenceId={null}
          references={references} pendingCodes={pendingCodes} available={available} />
      </div>)}
    </div>
  </section>;
}
