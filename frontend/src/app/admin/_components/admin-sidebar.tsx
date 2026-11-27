"use client";

import { useState } from "react";
import { Logo, LogoMark } from "@/components/logo";
import { AdminNav } from "./admin-nav";
import { SidebarCollapseIcon, SidebarExpandIcon } from "./icons";

export function AdminSidebar() {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={`flex shrink-0 flex-col gap-4 overflow-hidden border-b border-line px-3 py-4 transition-[width] duration-200 ease-out md:gap-8 md:border-r md:border-b-0 md:py-6 ${
        collapsed ? "md:w-16" : "md:w-60"
      }`}
    >
      <div className="relative px-2">
        <div
          className={`transition-opacity duration-200 ${
            collapsed ? "md:opacity-0" : ""
          }`}
        >
          <Logo />
        </div>
        <LogoMark
          className={`pointer-events-none absolute top-0 left-2 h-5 w-5 opacity-0 transition-opacity duration-200 ${
            collapsed ? "md:opacity-100" : ""
          }`}
        />
      </div>
      <AdminNav collapsed={collapsed} />
      <button
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="hidden items-center justify-center self-end rounded-md p-1.5 text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground md:mt-auto md:flex"
      >
        {collapsed ? (
          <SidebarExpandIcon className="h-5 w-5" />
        ) : (
          <SidebarCollapseIcon className="h-5 w-5" />
        )}
      </button>
    </aside>
  );
}
