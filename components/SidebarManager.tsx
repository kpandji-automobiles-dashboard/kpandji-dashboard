"use client";

import {
  Home,
  Users,
  Truck,
  ClipboardList,
  AlertTriangle,
  CarFront,
  Wrench,
  ClipboardCheck,
  FileSpreadsheet,
  Container,
  Settings,
  ListOrdered,
  FileEdit,
  Database,
  Ship,
  Building2,
  Mail,
  MessageSquare,
  Calendar
} from "lucide-react";
import Link from "next/link";
import clsx from "clsx";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";

// Organized navigation items with corrected IDs and best icons
const navItems = [
  {
    id: 1,
    icon: <Home className="w-5 h-5" />,
    label: "Dashboard",
    href: "/manager",
    category: "main"
  },
  {
    id: 2,
    icon: <Database className="w-5 h-5" />,
    label: "SISTRE FACTURE",
    href: "/manager/sistre",
    category: "main"
  },
  {
    id: 3,  
    icon: <Calendar className="w-5 h-5" />,
    label: "AGENDA",
    href: "/manager/agenda",
    category: "main"
  },
  {
    id: 4,
    icon: <ClipboardList className="w-5 h-5" />,
    label: "Commandes",
    href: "/manager/commandes",
    category: "commandes"
  },
  {
    id: 5,
    icon: <ListOrdered className="w-5 h-5" />,
    label: "Tableau Commandes",
    href: "/manager/tableau-commandes",
    category: "commandes"
  },
  {
    id: 6,
    icon: <Container className="w-5 h-5" />,
    label: "Conteneurs Chargés",
    href: "/manager/listeConteneurs",
    category: "commandes"
  },
  {
    id: 7,
    icon: <Ship className="w-5 h-5" />,
    label: "Conteneurs Transit",
    href: "/manager/conteneur-transit",
    category: "commandes"
  },
  {
    id: 8,
    icon: <Truck className="w-5 h-5" />,
    label: "Conteneurs arrivés",
    href: "/manager/conteneur-arrives",
    category: "commandes"
  },
  
  {
    id: 10,
    icon: <AlertTriangle className="w-5 h-5" />,
    label: "Réclamation Pièces",
    href: "/manager/reclamationpieces",
    category: "commandes"
  },
  {
    id: 11,
    icon: <Wrench className="w-5 h-5" />,
    label: "Ordre Montage",
    href: "/manager/ordre-montage",
    category: "operations"
  },
  {
    id: 12,
    icon: <FileEdit className="w-5 h-5" />,
    label: "Ordre Correction",
    href: "/manager/correction",
    category: "operations"
  },
  {
    id: 13,
    icon: <CarFront className="w-5 h-5" />,
    label: "Livraison Voiture",
    href: "/manager/livraison-voiture",
    category: "operations"
  },
  {
    id: 14,
    icon: <FileSpreadsheet className="w-5 h-5" />,
    label: "Rapport Montages",
    href: "/manager/rapportmontages",
    category: "reports"
  },
  {
    id: 15,
    icon: <ClipboardCheck className="w-5 h-5" />,
    label: "Rapport Vérification",
    href: "/manager/rapportverification",
    category: "reports"
  },
  {
    id: 16,
    icon: <Building2 className="w-5 h-5" />,
    label: "Départements",
    href: "/manager/departements",
    category: "reports"
  },
  {
    id: 17,
    icon: <Settings className="w-5 h-5" />,
    label: "Paramètres",
    href: "/manager/parametres",
    category: "settings"
  },
  {
    id: 18,
    icon: <Mail className="w-5 h-5" />,
    label: "Numéro Courrier",
    href: "/manager/numero-courrier",
    category: "Communication"
  },
  {
    id: 19,
    icon: <MessageSquare className="w-5 h-5" />,
    label: "Messages",
    href: "/manager/messages",
    category: "Communication"
  },
];

const SidebarManager = ({ isOpen, onNavigate }: { isOpen: boolean; onNavigate?: () => void }) => {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const groupedItems = navItems.reduce((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {} as Record<string, typeof navItems>);

  const categoryLabels: Record<string, string> = {
    main: "Principal",
    commandes: "Commandes",
    operations: "Opérations",
    reports: "Rapports",
    settings: "Configuration",
    Communication: "Communication",
  };

  return (
    <aside
      className="flex h-full w-full flex-col overflow-hidden bg-[#0c1222] text-white"
      role="navigation"
      aria-label="Navigation principale du manager"
    >
      <div className="relative overflow-hidden border-b border-white/10 px-3 py-4">
        <div className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-amber-400/20 blur-2xl" />
        <div className={clsx("relative flex items-center", isOpen ? "gap-3" : "justify-center")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Kpandji" className="h-9 w-9 shrink-0 rounded-xl bg-white object-contain p-1" />
          {isOpen && (
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold tracking-wide">Manager</h2>
              <p className="truncate text-[11px] text-amber-200/80">Kpandji Automobiles</p>
            </div>
          )}
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2 py-4">
        {Object.entries(groupedItems).map(([category, items]) => (
          <div key={category}>
            {isOpen && (
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-200/70">
                {categoryLabels[category] ?? category}
              </p>
            )}
            <div className="space-y-1">
              {items.map((item) => {
                const isActive = mounted && (item.href === "/manager"
                  ? pathname === "/manager"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`));

                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    title={item.label}
                    onClick={onNavigate}
                    className={clsx(
                      "group flex min-h-11 items-center rounded-xl text-sm font-medium transition",
                      isOpen ? "gap-3 px-2.5" : "justify-center px-0",
                      isActive
                        ? "bg-white text-[#0c1222] shadow-[0_8px_20px_-12px_rgba(251,191,36,0.9)]"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    )}
                    aria-label={item.label}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <span
                      className={clsx(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition",
                        isActive ? "bg-amber-400 text-[#0c1222]" : "bg-white/5 text-amber-100 group-hover:bg-amber-400/20 group-hover:text-amber-200"
                      )}
                    >
                      {item.icon}
                    </span>
                    {isOpen && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className={clsx("m-2 flex items-center rounded-2xl bg-white/5 px-2.5 py-2.5 ring-1 ring-white/10", isOpen ? "gap-3" : "justify-center")}>
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
          <span className="absolute right-0 top-0 h-2 w-2 rounded-full bg-emerald-400" />
          <Users className="h-4 w-4" />
        </span>
        {isOpen && (
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">Session manager</p>
            <p className="text-[11px] text-emerald-300/80">En ligne</p>
          </div>
        )}
      </div>
    </aside>
  );
};

export default SidebarManager;
