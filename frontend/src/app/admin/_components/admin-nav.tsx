"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AttendanceLogsIcon,
  DevicesIcon,
  EventsIcon,
  MembersIcon,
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
] as const;

export function AdminNav({ collapsed = false }: { collapsed?: boolean }) {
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
            className={`flex items-center gap-2 whitespace-nowrap rounded-md px-2 py-1.5 text-sm transition-[color,background-color,gap] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
              collapsed ? "md:justify-center md:gap-0" : ""
            } ${
              active
                ? "bg-foreground text-background"
                : "text-muted hover:bg-surface-hover hover:text-foreground"
            }`}
          >
            <item.Icon className="h-4 w-4 shrink-0" />
            <span
              className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ${
                collapsed ? "md:max-w-0 md:opacity-0" : "md:max-w-40"
              }`}
            >
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
