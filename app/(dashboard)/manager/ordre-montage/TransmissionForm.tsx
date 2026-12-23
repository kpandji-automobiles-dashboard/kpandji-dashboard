"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

type Commande = {
  id: string;
  etapeCommande: string;
  availableVehicles: number;
  voitureModel: { model: string } | null;
  client: { nom: string } | null;
  clientEntreprise: { nom_entreprise: string } | null;
};
type Chassis = { id: string; chassisNumber: string; chassisFlag: string };
type Version = { id: string; version: number; count: number };
type Line = { id: string; commandeId: string; numeroChassisId: string; partListVersionId: string };

const firstLine = (): Line => ({ id: "line-1", commandeId: "", numeroChassisId: "", partListVersionId: "" });

function OrderLine({
  line, index, lines, commandes, chassis, disabled, onChange, onRemove,
}: {
  line: Line; index: number; lines: Line[]; commandes: Commande[]; chassis: Chassis[];
  disabled: boolean; onChange: (id: string, patch: Partial<Line>) => void; onRemove: (id: string) => void;
}) {
  const [versions, setVersions] = useState<Version[]>([]);
  const [versionMessage, setVersionMessage] = useState("");
  const currentCommandeId = useRef(line.commandeId);
  currentCommandeId.current = line.commandeId;
  const commande = commandes.find(item => item.id === line.commandeId);

  useEffect(() => {
    if (!line.commandeId) return;
    let current = true;
    fetch(`/api/ordre-montage/versions?commandeId=${encodeURIComponent(line.commandeId)}`, { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Versions indisponibles");
        return response.json() as Promise<Version[]>;
      })
      .then(items => {
        if (!current || currentCommandeId.current !== line.commandeId) return;
        setVersions(items);
        setVersionMessage(items.length ? "" : "Aucune composition officielle pour ce modèle.");
      })
      .catch(() => { if (current && currentCommandeId.current === line.commandeId) setVersionMessage("Impossible de charger les compositions."); });
    return () => { current = false; };
  }, [line.commandeId]);

  const availableChassis = chassis.filter(item =>
    item.chassisFlag === "DISPONIBLE" &&
    (!lines.some(other => other.id !== line.id && other.numeroChassisId === item.id) ||
      item.id === line.numeroChassisId),
  );
  return (
    <fieldset disabled={disabled} className="space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-indigo-900">Ordre de montage {index + 1}</h3>
        {lines.length > 1 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onRemove(line.id)}>
            <Trash2 className="mr-1 h-4 w-4" /> Supprimer
          </Button>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor={`commande-${line.id}`}>Commande *</Label>
        <select id={`commande-${line.id}`} value={line.commandeId}
          onChange={event => { setVersions([]); setVersionMessage(""); onChange(line.id, { commandeId: event.target.value, partListVersionId: "" }); }}
          required className="w-full rounded-md border border-gray-300 bg-white p-2">
          <option value="">Sélectionner une commande</option>
          {commandes.map(item => (
            <option key={item.id} value={item.id}>
              {item.id} · {item.client?.nom ?? item.clientEntreprise?.nom_entreprise ?? "Client non renseigné"} · {item.availableVehicles} véhicule(s) disponible(s)
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`chassis-${line.id}`}>Numéro de châssis (VIN) *</Label>
        <select id={`chassis-${line.id}`} value={line.numeroChassisId}
          onChange={event => onChange(line.id, { numeroChassisId: event.target.value })}
          required className="w-full rounded-md border border-gray-300 bg-white p-2">
          <option value="">Sélectionner un VIN disponible</option>
          {availableChassis.map(item => <option key={item.id} value={item.id}>{item.chassisNumber}</option>)}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`modele-${line.id}`}>Modèle du véhicule</Label>
        <input id={`modele-${line.id}`} readOnly value={commande?.voitureModel?.model ?? ""}
          placeholder="Déterminé par la commande" className="w-full rounded-md border border-gray-200 bg-gray-100 p-2 text-gray-700" />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`version-${line.id}`}>Version de composition (facultative)</Label>
        <select id={`version-${line.id}`} value={line.partListVersionId} disabled={!line.commandeId}
          onChange={event => onChange(line.id, { partListVersionId: event.target.value })}
          className="w-full rounded-md border border-gray-300 bg-white p-2">
          <option value="">Sans version</option>
          {versions.map(item => <option key={item.id} value={item.id}>Version {item.version} · {item.count} pièce(s)</option>)}
        </select>
        {versionMessage && <p className="text-sm text-amber-700">{versionMessage}</p>}
        {!line.partListVersionId && <p className="text-xs text-gray-600">Une composition devra être associée avant la réservation et le lancement.</p>}
      </div>
    </fieldset>
  );
}

export default function TransmissionForm({ onSuccess, onClose, onBusyChange }: {
  onSuccess: () => Promise<boolean>; onClose: () => void; onBusyChange: (busy: boolean) => void;
}) {
  const [lines, setLines] = useState<Line[]>([firstLine()]);
  const [commandes, setCommandes] = useState<Commande[]>([]);
  const [chassis, setChassis] = useState<Chassis[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const nextId = useRef(2);
  const submitting = useRef(false);

  useEffect(() => {
    let current = true;
    Promise.all([
      fetch("/api/ordre-montage/eligible-commandes", { cache: "no-store" }).then(async r => { if (!r.ok) throw new Error("Commandes indisponibles"); return r.json() as Promise<Commande[]>; }),
      fetch("/api/numero-chassis", { cache: "no-store" }).then(async r => { if (!r.ok) throw new Error("VIN indisponibles"); return r.json() as Promise<Chassis[]>; }),
    ]).then(([orders, vins]) => {
      if (!current) return;
      setCommandes(orders);
      setChassis(vins);
    }).catch(() => { if (current) setError("Impossible de charger les commandes ou les VIN."); });
    return () => { current = false; };
  }, []);

  function changeLine(id: string, patch: Partial<Line>) {
    setLines(current => current.map(line => line.id === id ? { ...line, ...patch } : line));
    setError("");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!lines.length || lines.some(line => !line.commandeId || !line.numeroChassisId) ||
        new Set(lines.map(line => line.numeroChassisId)).size !== lines.length) {
      setError("Chaque ordre doit avoir une commande et un VIN différent.");
      return;
    }
    for (const commande of commandes) {
      if (lines.filter(line => line.commandeId === commande.id).length > commande.availableVehicles) {
        setError(`La commande ${commande.id} n'a pas assez de véhicules disponibles.`);
        return;
      }
    }
    submitting.current = true;
    setIsSubmitting(true);
    onBusyChange(true);
    setError("");
    let transmitted = false;
    try {
      const response = await fetch("/api/ordre-montage", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orders: lines.map(({ commandeId, numeroChassisId, partListVersionId }) => ({
          commandeId, numeroChassisId, ...(partListVersionId ? { partListVersionId } : {}),
        })) }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) throw new Error(result?.error ?? "Transmission refusée");
      transmitted = true;
      toast.success(`${result.orders.length} ordre(s) transmis.`);
      setLines([firstLine()]);
      nextId.current = 2;
      onClose();
      try {
        if (!(await onSuccess())) toast.error("Ordres transmis, mais l'actualisation a échoué. Rechargez la page.");
      } catch { toast.error("Ordres transmis, mais l'actualisation a échoué. Rechargez la page."); }
    } catch (cause) {
      if (!transmitted) setError(cause instanceof Error ? cause.message : "Transmission impossible");
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
      onBusyChange(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5 p-6">
      <fieldset disabled={isSubmitting} className="space-y-5">
        {lines.map((line, index) => (
          <OrderLine key={line.id} line={line} index={index} lines={lines} commandes={commandes}
            chassis={chassis} disabled={isSubmitting} onChange={changeLine}
            onRemove={id => setLines(current => current.filter(item => item.id !== id))} />
        ))}
        <Button type="button" variant="outline" onClick={() => setLines(current => [...current, {
          id: `line-${nextId.current++}`, commandeId: "", numeroChassisId: "", partListVersionId: "",
        }])} disabled={lines.length >= 100}>
          <Plus className="mr-2 h-4 w-4" /> Ajouter un véhicule
        </Button>
        <p className="text-sm text-gray-700">{lines.length} ordre(s) à transmettre</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700">Transmettre les ordres</Button>
      </fieldset>
    </form>
  );
}
