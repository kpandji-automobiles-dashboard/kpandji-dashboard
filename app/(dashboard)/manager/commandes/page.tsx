import { getCommandesCreeesManager } from "@/lib/actions/commande";
import { getDossiersCommandeAEffectuer } from "@/lib/actions/dossier-clientele";
import { getAllModele } from "@/lib/actions/modele";
import CommandeCarteActions from "./CommandeCarteActions";
import CommandeInstitutionnelleButton from "./CommandeInstitutionnelleButton";

export const dynamic = "force-dynamic";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = (parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "");
  return letters.toUpperCase() || "?";
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400">{label}</span>
      <span className="truncate text-sm font-semibold text-slate-950">{value}</span>
    </div>
  );
}

export default async function ManagerCommandesPage() {
  const [dossiers, commandes, modelesResult] = await Promise.all([
    getDossiersCommandeAEffectuer(),
    getCommandesCreeesManager(),
    getAllModele(),
  ]);
  const modeles = (modelesResult.success ? modelesResult.data ?? [] : []).map((modele) => ({
    id: modele.id,
    model: modele.model,
  }));
  const paiements = dossiers.reduce((total, dossier) => total + dossier.paiements, 0);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-3 py-4 sm:px-6 sm:py-8">
      <header className="overflow-hidden rounded-3xl bg-white shadow-[0_18px_50px_-28px_rgba(15,23,42,0.45)] ring-1 ring-slate-200">
        <div className="flex flex-col gap-4 border-b-2 border-slate-950 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Kpandji" className="h-12 w-auto" />
            <div>
              <p className="text-sm font-bold tracking-wide text-slate-950">KPANDJI AUTOMOBILES</p>
              <p className="text-xs text-slate-500">Commandes à lancer après paiement client</p>
            </div>
          </div>
          <CommandeInstitutionnelleButton modeles={modeles} />
        </div>
        <div className="grid grid-cols-1 gap-px bg-slate-200 sm:grid-cols-3">
          <div className="bg-amber-100 px-5 py-4 sm:px-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Commande à effectuer</p>
            <p className="text-2xl font-semibold text-slate-950">{dossiers.length}</p>
          </div>
          <div className="bg-sky-100 px-5 py-4 sm:px-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Paiements reçus</p>
            <p className="text-2xl font-semibold text-slate-950">{paiements}</p>
          </div>
          <div className="bg-emerald-100 px-5 py-4 sm:px-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Commandes créées</p>
            <p className="text-2xl font-semibold text-slate-950">{commandes.length}</p>
          </div>
        </div>
      </header>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-700">En attente</p>
            <h2 className="text-lg font-semibold text-slate-950">Commande à effectuer</h2>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">{dossiers.length}</span>
        </div>
        {dossiers.length === 0 ? (
          <div className="rounded-3xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
            <p className="text-sm font-semibold text-slate-950">Aucune commande à effectuer</p>
            <p className="mt-1 text-sm text-slate-500">Les dossiers apparaissent ici dès qu&apos;un client a effectué un paiement.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {dossiers.map((dossier) => (
              <article key={dossier.id} className="flex flex-col rounded-3xl bg-white p-5 shadow-[0_18px_40px_-28px_rgba(15,23,42,0.45)] ring-1 ring-slate-200">
                <div className="flex items-start gap-3">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-lg font-semibold text-amber-950">
                    {initials(dossier.prospectNom)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-lg font-semibold text-slate-950">{dossier.prospectNom}</h3>
                    <p className="truncate text-sm text-slate-500">
                      {dossier.prospectType === "ENTREPRISE" ? "Entreprise" : "Particulier"} · {dossier.numero}
                    </p>
                  </div>
                </div>
                <span className="mt-4 w-fit rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-900">
                  {dossier.statut}
                </span>
                <div className="mt-4 flex-1 space-y-2.5 border-t border-slate-100 pt-4">
                  <Line label="Modèle" value={dossier.modele || "—"} />
                  <Line label="Couleur" value={dossier.couleur || "—"} />
                  <Line label="Transmission" value={dossier.transmission || "—"} />
                  <Line label="Commercial" value={dossier.commercialNom} />
                  <Line label="Paiements" value={String(dossier.paiements)} />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">Lancées</p>
            <h2 className="text-lg font-semibold text-slate-950">Commandes créées</h2>
          </div>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">{commandes.length}</span>
        </div>
        {commandes.length === 0 ? (
          <div className="rounded-3xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
            <p className="text-sm font-semibold text-slate-950">Aucune commande créée</p>
            <p className="mt-1 text-sm text-slate-500">Les commandes client et institutionnelles apparaissent ici.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {commandes.map((commande) => (
              <article key={commande.id} className="flex flex-col rounded-3xl bg-white p-5 shadow-[0_18px_40px_-28px_rgba(15,23,42,0.45)] ring-1 ring-slate-200">
                <div className="flex items-start gap-3">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-lg font-semibold text-emerald-950">
                    {initials(commande.nom)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-lg font-semibold text-slate-950">{commande.nom}</h3>
                    <p className="truncate text-sm text-slate-500">{commande.origine}</p>
                  </div>
                </div>
                <span className="mt-4 w-fit rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                  {commande.dispatchIds.length === 0 ? "Dispatchée" : "Créée"} · {commande.quantite}
                </span>
                <div className="mt-4 flex-1 space-y-2.5 border-t border-slate-100 pt-4">
                  <Line label="Modèle" value={commande.modele || "—"} />
                  <Line label="Couleur" value={commande.couleur} />
                  <Line label="Transmission" value={commande.transmission} />
                  <Line label="Motorisation" value={commande.motorisation} />
                  <Line label="Livraison" value={commande.dateLivraison} />
                </div>
                <CommandeCarteActions ids={commande.ids} dispatchIds={commande.dispatchIds} />
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
