"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";

export default function CommandeCarteActions({
  ids,
  dispatchIds,
}: {
  ids: string[];
  dispatchIds: string[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"delete" | "dispatch" | null>(null);
  const dejaDispatch = dispatchIds.length === 0;

  async function supprimer() {
    if (!confirm("Êtes-vous sûr de vouloir supprimer cette commande ?")) return;
    setBusy("delete");
    try {
      for (const id of ids) {
        const response = await fetch(`/api/commandes/${id}`, { method: "DELETE" });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.error || "Erreur lors de la suppression");
        }
      }
      toast.success("Commande supprimée avec succès");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erreur lors de la suppression de la commande");
    } finally {
      setBusy(null);
    }
  }

  async function dispatcher() {
    if (dejaDispatch) return;
    if (!confirm("Êtes-vous sûr de vouloir dispatcher cette commande ?")) return;
    setBusy("dispatch");
    try {
      for (const id of dispatchIds) {
        const response = await fetch(`/api/commandes/${id}/dispatch`, { method: "POST" });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.error || "Erreur lors du dispatch");
        }
      }
      toast.success("Commande dispatchée avec succès");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erreur lors du dispatch de la commande");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
      <button
        type="button"
        title="Supprimer"
        aria-label="Supprimer"
        disabled={busy !== null}
        onClick={() => void supprimer()}
        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-rose-50 px-3 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100 disabled:opacity-50"
      >
        {busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
        Supprimer
      </button>
      <button
        type="button"
        title={dejaDispatch ? "Déjà dispatchée" : "Dispatcher"}
        aria-label="Dispatcher"
        disabled={busy !== null || dejaDispatch}
        onClick={() => void dispatcher()}
        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-slate-950 px-3 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
      >
        {busy === "dispatch" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        {dejaDispatch ? "Dispatchée" : "Dispatcher"}
      </button>
    </div>
  );
}
