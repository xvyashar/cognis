"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AccountIcon,
  AttendanceLogsIcon,
  DevicesIcon,
  EventsIcon,
  MembersIcon,
  SignOutIcon,
} from "./icons";

const items = [
  { href: "/admin/members", label: "Members", Icon: MembersIcon },
  { href: "/admin/devices", label: "Devices", Icon: DevicesIcon },
  { href: "/admin/events", label: "Events", Icon: EventsIcon },
  {
    href: "/admin/attendance-logs",
    label: "Attendance Logs",
    Icon: AttendanceLogsIcon,
  },
  { href: "/admin/account", label: "Account", Icon: AccountIcon },
] as const;

function itemClass(active: boolean, collapsed: boolean) {
  return `flex items-center gap-2 whitespace-nowrap rounded-md px-2 py-1.5 text-sm transition-[color,background-color,gap] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
    collapsed ? "md:justify-center md:gap-0" : ""
  } ${
    active
      ? "bg-foreground text-background"
      : "text-muted hover:bg-surface-hover hover:text-foreground"
  }`;
}

function labelClass(collapsed: boolean) {
  return `overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ${
    collapsed ? "md:max-w-0 md:opacity-0" : "md:max-w-40"
  }`;
}

export function AdminNav({
  collapsed = false,
  onSignOut,
}: {
  collapsed?: boolean;
  onSignOut: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-row gap-1 overflow-x-auto md:flex-col">
      {items.map((item) => {
        const active =
          pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            title={collapsed ? item.label : undefined}
            className={itemClass(active, collapsed)}
          >
            <item.Icon className="h-4 w-4 shrink-0" />
            <span className={labelClass(collapsed)}>{item.label}</span>
          </Link>
        );
      })}
      <button
        type="button"
        onClick={onSignOut}
        aria-label="Sign out"
        title={collapsed ? "Sign out" : undefined}
        className={itemClass(false, collapsed)}
      >
        <SignOutIcon className="h-4 w-4 shrink-0" />
        <span className={labelClass(collapsed)}>Sign out</span>
      </button>
    </nav>
  );
}
