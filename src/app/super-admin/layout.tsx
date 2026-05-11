"use client";

import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { LogOut, Building2, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const pathname = usePathname();

  const navItem = (href: string, label: string, Icon: React.ComponentType<{ className?: string }>) => {
    const active = pathname === href || pathname.startsWith(href + "/");
    return (
      <Link
        href={href}
        className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition ${
          active
            ? "bg-[#163300] text-[#9FE870]"
            : "text-[#454745] hover:bg-[rgba(22,51,0,0.06)]"
        }`}
      >
        <Icon className="h-4 w-4" />
        {label}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAFAF7]">
      <header className="sticky top-0 z-20 border-b border-[rgba(14,15,12,0.08)] bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-6">
          <Link href="/super-admin" className="flex items-center gap-2">
            <span className="rounded-md bg-[#163300] px-2 py-1 text-xs font-bold tracking-tight text-[#9FE870]">
              MARK BOT
            </span>
            <span className="text-sm font-semibold text-[#0E0F0C]">Super Admin</span>
          </Link>
          <nav className="ml-6 flex items-center gap-1">
            {navItem("/super-admin", "Organizations", Building2)}
            {navItem("/super-admin/metrics", "Metrics", BarChart3)}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-xs text-[#6A6C6A] sm:inline">
              {session?.user?.email}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => signOut({ callbackUrl: "/auth/login" })}
              className="text-[#454745]"
            >
              <LogOut className="mr-1 h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
    </div>
  );
}
