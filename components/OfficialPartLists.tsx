"use client";

import { useState } from "react";

export type OfficialModel = { id: string; model: string };
export type OfficialVersion = { id: string; voitureModelId: string; version: number; createdAt: string;
  createdBy: { firstName: string; lastName: string };
  partLines: { id: string; pieceReferenceId: string; quantity: number; pieceReference: { partCode: string; name: string } }[] };

export default function OfficialPartLists({ models, versions }: { models: OfficialModel[]; versions: OfficialVersion[] }) {
  const [modelId, setModelId] = useState(models[0]?.id ?? "");
  const selected = versions.filter((version) => version.voitureModelId === modelId).sort((a, b) => b.version - a.version);
  return <section className="rounded-xl border bg-white p-5 shadow-sm">
    <h2 className="text-lg font-semibold">Compositions officielles</h2>
    <p className="text-sm text-slate-600">Les propositions en attente ne figurent pas ici.</p>
    <select aria-label="Modèle de véhicule" value={modelId} onChange={(event) => setModelId(event.target.value)} className="mt-3 rounded border p-2">
      {models.map((model) => <option key={model.id} value={model.id}>{model.model}</option>)}
    </select>
    {!selected.length && <p className="mt-3">Aucune version officielle pour ce modèle.</p>}
    {selected.map((version, index) => <details key={version.id} className="mt-3 rounded border p-3" open={index === 0}>
      <summary className="cursor-pointer font-medium">{index === 0 ? "Dernière version" : "Ancienne version"} · Version {version.version} · {new Date(version.createdAt).toLocaleDateString("fr-FR")} · {version.createdBy.firstName} {version.createdBy.lastName}</summary>
      <ul className="mt-2 list-disc pl-6 text-sm">{version.partLines.map((line) => <li key={line.id}>{line.pieceReference.partCode} · {line.pieceReference.name} : {line.quantity}</li>)}</ul>
    </details>)}
  </section>;
}
