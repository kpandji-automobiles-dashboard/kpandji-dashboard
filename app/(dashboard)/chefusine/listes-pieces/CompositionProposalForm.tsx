"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { submitModelPartListProposal } from "@/lib/actions/model-part-list-proposal";
import type { SubmitModelPartListProposalInput } from "@/lib/model-part-list-proposal-validation";

type Model = { id: string; model: string };
type Reference = { id: string; partCode: string; name: string };
type Version = { id: string; voitureModelId: string; version: number; partLines: { pieceReferenceId: string; quantity: number }[] };
type DraftLine = { key: number; pieceReferenceId: string; quantity: string; modelIds: string[]; remove: boolean };
const blank = (key: number): DraftLine => ({ key, pieceReferenceId: "", quantity: "1", modelIds: [], remove: false });

export default function CompositionProposalForm({ models, references, versions, refreshToken }: { models: Model[]; references: Reference[]; versions: Version[]; refreshToken: string }) {
  const router = useRouter();
  const [lines, setLines] = useState<DraftLine[]>([blank(0)]);
  const nextKey = useRef(1);
  const [baseVersions, setBaseVersions] = useState<Version[] | null>(null);
  const [awaitingRefresh, setAwaitingRefresh] = useState(false);
  const previousRefreshToken = useRef(refreshToken);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (previousRefreshToken.current !== refreshToken) {
      previousRefreshToken.current = refreshToken;
      setAwaitingRefresh(false);
    }
  }, [refreshToken]);
  const latest = useMemo(() => {
    const map = new Map<string, Version>();
    for (const version of baseVersions ?? versions) {
      const previous = map.get(version.voitureModelId);
      if (!previous || version.version > previous.version) map.set(version.voitureModelId, version);
    }
    return map;
  }, [baseVersions, versions]);
  function freezeBase() { setBaseVersions((current) => current ?? versions); }
  function change(key: number, patch: Partial<DraftLine>) {
    freezeBase();
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }
  function toggle(line: DraftLine, id: string) {
    change(line.key, { modelIds: line.modelIds.includes(id) ? line.modelIds.filter((item) => item !== id) : [...line.modelIds, id] });
  }
  function restart() {
    if (baseVersions && !window.confirm("Abandonner cette proposition et charger les dernières compositions ?")) return;
    setLines([blank(nextKey.current++)]);
    setBaseVersions(null);
    setMessage("");
    setAwaitingRefresh(true);
    router.refresh();
  }
  function build(): SubmitModelPartListProposalInput {
    if (!lines.length) throw new Error("Ajoutez une ligne.");
    const targets = new Map<string, SubmitModelPartListProposalInput["targets"][number]>();
    const pairs = new Set<string>();
    for (const line of lines) {
      if (!references.some((ref) => ref.id === line.pieceReferenceId)) throw new Error("Choisissez une référence officielle pour chaque ligne.");
      if (!line.modelIds.length) throw new Error("Choisissez au moins un modèle par ligne.");
      const quantity = Number(line.quantity);
      if (!line.remove && (!Number.isSafeInteger(quantity) || quantity <= 0)) throw new Error("La quantité doit être un entier positif.");
      for (const modelId of line.modelIds) {
        if (!models.some((model) => model.id === modelId)) throw new Error("Modèle inconnu.");
        const pair = modelId + ":" + line.pieceReferenceId;
        if (pairs.has(pair)) throw new Error("Même référence sélectionnée deux fois pour un modèle.");
        pairs.add(pair);
        const version = latest.get(modelId);
        const old = version?.partLines.find((part) => part.pieceReferenceId === line.pieceReferenceId);
        if (line.remove && !old) throw new Error("Impossible de retirer une référence absente.");
        if (!line.remove && old?.quantity === quantity) throw new Error("Cette quantité est déjà la quantité officielle.");
        let target = targets.get(modelId);
        if (!target) { target = { voitureModelId: modelId, baseVersionId: version?.id ?? null, lines: [] }; targets.set(modelId, target); }
        target.lines.push({ pieceReferenceId: line.pieceReferenceId, operation: line.remove ? "RETRAIT" : old ? "MODIFICATION" : "AJOUT", quantity: line.remove ? null : quantity });
      }
    }
    return { targets: [...targets.values()] };
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current || awaitingRefresh) return;
    setMessage("");
    let input: SubmitModelPartListProposalInput;
    try { input = build(); } catch (error) { setMessage(error instanceof Error ? error.message : "Proposition invalide."); return; }
    busyRef.current = true; setBusy(true);
    try {
      const result = await submitModelPartListProposal(input);
      if (!result.success) { setMessage(result.error); return; }
      setMessage("Proposition soumise pour validation.");
      setLines([blank(nextKey.current++)]);
      setBaseVersions(null);
      setAwaitingRefresh(true);
      router.refresh();
    } catch { setMessage("Impossible de soumettre la proposition."); }
    finally { busyRef.current = false; setBusy(false); }
  }
  return <section className="rounded-xl border bg-white p-5 shadow-sm">
    <h2 className="text-lg font-semibold">Nouvelle proposition de composition</h2>
    <p className="text-sm text-slate-600">La soumission ne publie pas de nouvelle version.</p>
    <form onSubmit={submit} className="mt-4 space-y-3">
      <fieldset disabled={busy || awaitingRefresh} className="space-y-3 disabled:opacity-60">
      <div className="hidden gap-2 text-sm font-medium md:grid md:grid-cols-[2fr_2fr_1fr_3fr_auto]"><span>Référence</span><span>Pièce</span><span>Quantité</span><span>Modèles visés</span><span /></div>
      {lines.map((line) => <div key={line.key} className="grid gap-2 rounded bg-slate-50 p-3 md:grid-cols-[2fr_2fr_1fr_3fr_auto]">
        <select aria-label="Référence" value={line.pieceReferenceId} onChange={(event) => change(line.key, { pieceReferenceId: event.target.value })} className="rounded border p-2"><option value="">Choisir</option>{references.map((ref) => <option key={ref.id} value={ref.id}>{ref.partCode}</option>)}</select>
        <span className="self-center">{references.find((ref) => ref.id === line.pieceReferenceId)?.name ?? "—"}</span>
        <div><input aria-label="Quantité" type="number" min="1" step="1" disabled={line.remove} value={line.quantity} onChange={(event) => change(line.key, { quantity: event.target.value })} className="w-full rounded border p-2" />
          <label className="flex gap-1 text-xs"><input type="checkbox" checked={line.remove} onChange={(event) => change(line.key, { remove: event.target.checked })} /> Retrait</label></div>
        <div><div className="flex flex-wrap gap-1">{models.map((model) => <label key={model.id} className="rounded border bg-white px-2 py-1 text-xs"><input type="checkbox" checked={line.modelIds.includes(model.id)} onChange={() => toggle(line, model.id)} /> {model.model}</label>)}</div>
          <div className="mt-1 flex flex-wrap gap-1">{line.modelIds.map((id) => <button type="button" key={id} onClick={() => toggle(line, id)} className="rounded-full bg-indigo-100 px-2 text-xs">{models.find((model) => model.id === id)?.model} ×</button>)}</div></div>
        <button type="button" onClick={() => { freezeBase(); setLines((current) => current.filter((item) => item.key !== line.key)); }} className="self-start rounded border p-2">Supprimer la ligne</button>
      </div>)}
      <div className="flex gap-3"><button type="button" onClick={() => { freezeBase(); setLines((current) => [...current, blank(nextKey.current++)]); }} className="rounded border px-3 py-2">Ajouter une ligne</button>
        <button type="button" onClick={restart} className="rounded border px-3 py-2">Recommencer</button>
        <button type="submit" disabled={!models.length || !references.length} className="rounded bg-indigo-700 px-4 py-2 text-white disabled:opacity-50">Soumettre la proposition</button></div>
      </fieldset>
      {awaitingRefresh && <p role="status">Actualisation des compositions officielles...</p>}
      {message && <p role="status">{message}</p>}
    </form>
  </section>;
}
