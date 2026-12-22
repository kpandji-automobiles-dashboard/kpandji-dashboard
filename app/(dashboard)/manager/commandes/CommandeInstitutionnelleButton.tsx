"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { creerCommandeInstitutionnelle } from "@/lib/actions/commande";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Modele = { id: string; model: string };

const VIDE = {
  institution: "",
  telephone: "",
  voitureModelId: "",
  couleur: "",
  motorisation: "ESSENCE",
  transmission: "MANUEL",
  nbr_portes: "5",
  quantite: "1",
  date_livraison: "",
};

export default function CommandeInstitutionnelleButton({ modeles }: { modeles: Modele[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(VIDE);

  function set<K extends keyof typeof VIDE>(key: K, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit() {
    if (!form.institution.trim() || !form.voitureModelId || !form.couleur.trim() || !form.date_livraison) {
      toast.error("Renseignez l'institution, le modèle, la couleur et la date de livraison");
      return;
    }
    setSaving(true);
    try {
      const result = await creerCommandeInstitutionnelle({
        institution: form.institution,
        telephone: form.telephone,
        voitureModelId: form.voitureModelId,
        couleur: form.couleur,
        motorisation: form.motorisation as "ESSENCE",
        transmission: form.transmission as "MANUEL",
        nbr_portes: form.nbr_portes,
        quantite: Number(form.quantite),
        date_livraison: form.date_livraison,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Commande institutionnelle créée");
      setForm(VIDE);
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Impossible de créer la commande");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
      >
        <Building2 className="h-4 w-4" />
        Commande institutionnelle
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Commande institutionnelle</DialogTitle>
            <DialogDescription>Renseignez l&apos;institution et le véhicule à commander.</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="institution">Institution</Label>
              <Input id="institution" value={form.institution} onChange={(e) => set("institution", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="telephone">Téléphone</Label>
              <Input id="telephone" value={form.telephone} onChange={(e) => set("telephone", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="modele">Modèle</Label>
              <select
                id="modele"
                value={form.voitureModelId}
                onChange={(e) => set("voitureModelId", e.target.value)}
                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Choisir un modèle</option>
                {modeles.map((modele) => (
                  <option key={modele.id} value={modele.id}>
                    {modele.model}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="couleur">Couleur</Label>
                <Input id="couleur" value={form.couleur} onChange={(e) => set("couleur", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quantite">Quantité</Label>
                <Input id="quantite" type="number" min={1} max={50} value={form.quantite} onChange={(e) => set("quantite", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="motorisation">Motorisation</Label>
                <select id="motorisation" value={form.motorisation} onChange={(e) => set("motorisation", e.target.value)} className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm">
                  <option value="ESSENCE">Essence</option>
                  <option value="DIESEL">Diesel</option>
                  <option value="ELECTRIQUE">Électrique</option>
                  <option value="HYBRIDE">Hybride</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="transmission">Transmission</Label>
                <select id="transmission" value={form.transmission} onChange={(e) => set("transmission", e.target.value)} className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm">
                  <option value="MANUEL">Manuel</option>
                  <option value="AUTOMATIQUE">Automatique</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="portes">Portes</Label>
                <select id="portes" value={form.nbr_portes} onChange={(e) => set("nbr_portes", e.target.value)} className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm">
                  <option value="2">2</option>
                  <option value="4">4</option>
                  <option value="5">5</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="livraison">Livraison</Label>
                <Input id="livraison" type="date" value={form.date_livraison} onChange={(e) => set("date_livraison", e.target.value)} />
              </div>
            </div>
            <Button type="button" disabled={saving} onClick={() => void submit()} className="bg-slate-950 text-white hover:bg-slate-800">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Créer la commande
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
