
"use client";

import { useState } from "react";
import clsx from "clsx";
import Header from "@/components/Header";
import SidebarDeveloppeur from "@/components/SidebarDeveloppeur";

export default function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  return (
    <div className="relative h-screen overflow-hidden">
      <div className="fixed top-0 left-0 right-0 z-50 h-16">
        <Header
          toggleSidebar={() =>
            setIsSidebarOpen((previous) => !previous)
          }
        />
      </div>

      <div
        className={clsx(
          "fixed top-24 left-0 z-40 h-[calc(100vh-4rem)] transition-all duration-500 ease-in-out",
          isSidebarOpen ? "w-52" : "w-20",
        )}
      >
        <SidebarDeveloppeur isOpen={isSidebarOpen} />
      </div>

      <div
        className={clsx(
          "fixed inset-0 z-30 bg-white/65 backdrop-blur-sm transition-opacity lg:hidden",
          isSidebarOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none",
        )}
        onClick={() => setIsSidebarOpen(false)}
      />

      <main
        className={clsx(
          "h-screen overflow-y-auto pt-16 transition-all duration-500 ease-in-out",
          isSidebarOpen ? "ml-52" : "ml-20",
        )}
      >
        <div className={clsx(isSidebarOpen ? "ml-13" : "ml-1")}>
          {children}
        </div>
      </main>
    </div>
  );
}
