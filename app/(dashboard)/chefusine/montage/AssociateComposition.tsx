"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Version = { id: string; version: number; count: number };

export default function AssociateComposition({
  orderId, onSuccess,
}: { orderId: string; onSuccess: () => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<Version[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [associated, setAssociated] = useState(false);

  async function openSelector() {
    setOpen(true);
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/ordre-montage/versions?ordreMontageId=${encodeURIComponent(orderId)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Versions indisponibles");
      setVersions(await response.json() as Version[]);
    } catch {
      setError("Impossible de charger les compositions.");
    } finally {
      setLoading(false);
    }
  }

  async function associate() {
    if (!selected || loading) return;
    if (!window.confirm("Associer cette composition ? Elle ne pourra pas être remplacée dans le processus actuel.")) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/ordre-montage/${encodeURIComponent(orderId)}/version`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partListVersionId: selected }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) throw new Error(result?.error ?? "Association impossible");
      setAssociated(true);
      if (!(await onSuccess())) setError("Composition associée, mais actualisation impossible. Rechargez la page.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Association impossible");
    } finally {
      setLoading(false);
    }
  }

  if (associated) return <p className="text-sm text-green-800">Composition associée. {error}</p>;
  if (!open) return <Button type="button" variant="outline" onClick={openSelector}>Associer une composition</Button>;
  return (
    <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3">
      <label className="block text-sm font-medium" htmlFor={`composition-${orderId}`}>Composition officielle</label>
      <select id={`composition-${orderId}`} value={selected} onChange={event => setSelected(event.target.value)}
        disabled={loading} className="w-full rounded-md border border-gray-300 bg-white p-2">
        <option value="">Choisir une version</option>
        {versions.map(item => <option key={item.id} value={item.id}>Version {item.version} · {item.count} pièce(s)</option>)}
      </select>
      {!loading && !versions.length && !error && <p className="text-sm text-amber-800">Aucune version compatible disponible.</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" disabled={!selected || loading} onClick={associate}>Confirmer</Button>
        <Button type="button" variant="outline" disabled={loading} onClick={() => setOpen(false)}>Annuler</Button>
      </div>
    </div>
  );
}
