
"use client";

import { useState, type FormEvent } from "react";
import { submitPieceReferenceProposal } from "@/lib/actions/piece-reference-proposal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

type Props = {
  partCode: string;
  initialName: string;
  sparePartIds: string[];
  onSuccess: () => void;
  onCancel: () => void;
};

export default function PieceReferenceProposalForm({
  partCode,
  initialName,
  sparePartIds,
  onSuccess,
  onCancel,
}: Props) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    setBusy(true);

    try {
      const result = await submitPieceReferenceProposal({
        partCode,
        name,
        sparePartIds,
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success("Proposition envoyée au service informatique.");

      onSuccess();
    } catch {
      toast.error("Impossible d'envoyer la proposition.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <h2 className="text-lg font-semibold">
        Proposer une nouvelle référence
      </h2>

      <label className="grid gap-1 text-sm">
        Code de la pièce

        <Input
          value={partCode}
          readOnly
          className="bg-slate-100"
        />
      </label>

      <label className="grid gap-1 text-sm">
        Nom proposé

        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={200}
          disabled={busy}
        />
      </label>

      <p className="text-sm text-slate-600">
        {sparePartIds.length} enregistrement(s) de pièces associé(s).
      </p>

      <p className="text-sm text-slate-500">
        La référence devra être validée par le service informatique.
        La vérification physique peut continuer indépendamment.
      </p>

      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          disabled={
            busy ||
            !name.trim() ||
            sparePartIds.length === 0
          }
        >
          {busy ? "Envoi en cours..." : "Soumettre la proposition"}
        </Button>

        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onCancel}
        >
          Annuler
        </Button>
      </div>
    </form>
  );
}
