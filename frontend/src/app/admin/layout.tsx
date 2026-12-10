import type { Metadata } from "next";
import { AuthGuard } from "@/components/auth-guard";
import { AdminSidebar } from "./_components/admin-sidebar";

export const metadata: Metadata = {
  title: "Admin — cognis",
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <AuthGuard scope="admin">
      <div className="flex min-h-screen flex-col text-foreground md:flex-row">
        <AdminSidebar />
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-10">
          {children}
        </main>
      </div>
    </AuthGuard>
  );
}
