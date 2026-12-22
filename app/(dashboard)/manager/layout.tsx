"use client";


import { useState } from "react";
import clsx from "clsx";
import Header from "@/components/Header";
import SidebarManager from "@/components/SidebarManager";

export default function Layout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  return (
    <div className="h-screen overflow-hidden relative">
      {/* Header */}
      <div className="fixed top-0 left-0 right-0 z-50 h-16 shadow-[inset_0_-2px_0_#fbbf24]">
        <Header toggleSidebar={() => setIsSidebarOpen((prev) => !prev)} />
      </div>

      {/* Sidebar */}
      <div
        className={clsx(
          "fixed top-16 left-0 z-40 h-[calc(100vh-4rem)] shadow-xl transition-transform duration-300 ease-out lg:shadow-none",
          isSidebarOpen
            ? "w-[min(18rem,calc(100vw-3.5rem))] translate-x-0 lg:w-60"
            : "w-60 -translate-x-full lg:w-16 lg:translate-x-0"
        )}
      >
        <SidebarManager
          isOpen={isSidebarOpen}
          onNavigate={() => {
            if (window.innerWidth < 1024) setIsSidebarOpen(false);
          }}
        />
      </div>

      <div
        className={clsx(
          "fixed inset-0 z-30 bg-slate-950/40 transition-opacity lg:hidden",
          isSidebarOpen ? "opacity-100" : "pointer-events-none opacity-0"
        )}
        onClick={() => setIsSidebarOpen(false)}
      />

      <main
        className={clsx(
          "h-screen overflow-y-auto pt-16 transition-[margin] duration-300",
          isSidebarOpen ? "lg:ml-60" : "lg:ml-16"
        )}
      >
        <div className="manager-shell min-h-full">{children}</div>
      </main>
    </div>
  );
}
