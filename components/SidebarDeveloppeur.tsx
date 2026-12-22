
"use client";

import {
  Code2,
  Package,
  ClipboardCheck,
} from "lucide-react";
import Link from "next/link";
import clsx from "clsx";
import { usePathname } from "next/navigation";

const navItems = [
  {
    id: 1,
    icon: <Package className="w-5 h-5" />,
    label: "Référentiel des pièces",
    href: "/developpeur/references",
  },
  {
    id: 2,
    icon: <ClipboardCheck className="w-5 h-5" />,
    label: "Propositions de références",
    href: "/developpeur/propositions-references",
  },
  {
    id: 3,
    icon: <Package className="w-5 h-5" />,
    label: "Listes de pièces",
    href: "/developpeur/listes-pieces",
  },
  {
    id: 4,
    icon: <ClipboardCheck className="w-5 h-5" />,
    label: "Propositions de compositions",
    href: "/developpeur/propositions-compositions",
  },
];

export default function SidebarDeveloppeur({
  isOpen,
}: {
  isOpen: boolean;
}) {
  const pathname = usePathname();

  const responsiveWidth = isOpen ? "md:w-64 w-20" : "w-20";

  return (
    <aside
      className={clsx(
        "h-full border-r border-gray-200 bg-white shadow-lg transition-all duration-300 ease-in-out overflow-y-auto -mt-10",
        responsiveWidth,
      )}
    >
      <div className="flex h-full flex-col bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
        <div className="border-b border-gray-200 bg-white/80 p-4">
          <div
            className={clsx(
              "flex items-center",
              isOpen ? "justify-start gap-3" : "justify-center",
            )}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-blue-600 to-indigo-700">
              <Code2 className="h-5 w-5 text-white" />
            </div>

            {isOpen && (
              <div className="hidden md:block">
                <h2 className="text-lg font-bold text-gray-900">
                  Développeur
                </h2>

                <p className="text-xs text-gray-500">
                  Service informatique
                </p>
              </div>
            )}
          </div>
        </div>

        <nav className="flex-1 space-y-2 p-4">
          {isOpen && (
            <h3 className="px-3 text-xs font-semibold uppercase text-gray-500">
              Référentiel
            </h3>
          )}

          {navItems.map((item) => {
            const isActive = pathname === item.href;

            return (
              <Link
                key={item.id}
                href={item.href}
                aria-label={item.label}
                aria-current={isActive ? "page" : undefined}
                className={clsx(
                  "group flex items-center rounded-xl px-3 py-2.5 transition-all",
                  isOpen
                    ? "justify-start gap-3"
                    : "justify-center",
                  isActive
                    ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg"
                    : "text-gray-700 hover:bg-white hover:shadow-sm",
                )}
              >
                <div className="shrink-0">
                  {item.icon}
                </div>

                <span
                  className={clsx(
                    "text-sm font-medium",
                    isOpen
                      ? "hidden md:block"
                      : "hidden",
                  )}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-gray-200 bg-white/80 p-4 text-center text-xs text-gray-500">
          {isOpen ? "Version 1.0" : "v1.0"}
        </div>
      </div>
    </aside>
  );
}
