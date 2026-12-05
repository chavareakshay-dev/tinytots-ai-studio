"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import type { SessionUser } from "@tinytots/shared";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { NAV_GROUPS, pageTitle, type NavItem } from "./nav";
import { UserMenu } from "./user-menu";

const COLLAPSE_KEY = "tinytots-sidebar-collapsed";

function isActive(pathname: string, item: NavItem): boolean {
  if (item.soon) return false;
  const base = item.href.split("#")[0] ?? item.href;
  if (base === "/dashboard") return pathname === "/dashboard";
  return pathname === base || pathname.startsWith(`${base}/`);
}

function NavLinks({
  user,
  collapsed = false,
  onNavigate,
}: {
  user: SessionUser;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav
      className={cn("flex-1 overflow-y-auto scrollbar-thin", collapsed ? "px-2 py-4" : "px-3 py-4")}
      aria-label="Studio navigation"
    >
      {NAV_GROUPS.map((group, groupIndex) => {
        const items = group.items.filter((item) => !item.adminOnly || user.role === "ADMIN");
        if (items.length === 0) return null;

        return (
          <div key={group.label} className={cn(groupIndex > 0 && (collapsed ? "mt-4 border-t border-border pt-4" : "mt-6"))}>
            {!collapsed ? (
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-[0.12em] text-muted/80 uppercase">
                {group.label}
              </p>
            ) : null}

            <div className="space-y-0.5">
              {items.map((item) => {
                const active = isActive(pathname, item);
                const Icon = item.icon;

                if (collapsed) {
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={onNavigate}
                      title={item.label}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "mx-auto flex size-10 items-center justify-center rounded-lg transition-colors",
                        active
                          ? "bg-surface-muted text-primary"
                          : "text-muted hover:bg-surface-muted hover:text-foreground",
                      )}
                    >
                      <Icon className="size-4" aria-hidden />
                      <span className="sr-only">{item.label}</span>
                    </Link>
                  );
                }

                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors",
                      active
                        ? "bg-surface-muted font-medium text-foreground"
                        : "text-muted hover:bg-surface-muted/70 hover:text-foreground",
                    )}
                  >
                    <Icon
                      className={cn(
                        "size-4 shrink-0",
                        active ? "text-primary" : "text-muted group-hover:text-foreground",
                      )}
                      aria-hidden
                    />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.soon ? (
                      <span className="rounded border border-border px-1 py-px text-[9px] font-medium tracking-wide text-muted uppercase">
                        Soon
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

function WorkspaceCard({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-lg border border-border bg-surface p-3", className)}>
      <p className="text-[10px] font-semibold tracking-[0.12em] text-muted uppercase">Workspace</p>
      <p className="mt-1 text-[13px] font-medium text-foreground">Personal studio</p>
      <Badge tone="accent" className="mt-1.5">
        Local · Zero-budget
      </Badge>
    </div>
  );
}

export function DashboardShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "true");
  }, []);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem(COLLAPSE_KEY, String(next));
  };

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface/60 transition-[width] duration-200 lg:flex",
          collapsed ? "w-[76px]" : "w-[264px]",
        )}
      >
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-border",
            collapsed ? "justify-center px-2" : "justify-between px-4",
          )}
        >
          <Logo showWordmark={!collapsed} href="/dashboard" />
          {!collapsed ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>

        {collapsed ? (
          <div className="flex justify-center py-2">
            <button
              type="button"
              onClick={toggleCollapsed}
              className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}

        {!collapsed ? <WorkspaceCard className="mx-3 mt-3" /> : null}

        <NavLinks user={user} collapsed={collapsed} />

        <div className={cn("shrink-0 border-t border-border p-3", collapsed && "flex justify-center")}>
          <UserMenu user={user} compact={collapsed} />
          {!collapsed ? (
            <p className="mt-2 px-1 text-[10px] text-muted">v1.0.0 · Phase 5</p>
          ) : null}
        </div>
      </aside>

      {/* Mobile navigation sheet */}
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent
          className="top-0 left-0 h-dvh max-h-dvh w-[280px] max-w-[85vw] translate-x-0 translate-y-0 rounded-none rounded-r-xl border-y-0 border-l-0 p-0 data-[state=open]:animate-[tt-sheet-in_200ms_cubic-bezier(0.16,1,0.3,1)]"
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">Studio navigation</DialogTitle>
          <div className="flex h-full flex-col">
            <div className="flex h-16 shrink-0 items-center px-4">
              <Logo href="/dashboard" />
            </div>
            <div className="px-3">
              <WorkspaceCard />
            </div>
            <NavLinks user={user} onNavigate={() => setMobileOpen(false)} />
            <div className="shrink-0 border-t border-border p-3">
              <UserMenu user={user} />
              <p className="mt-2 px-1 text-[10px] text-muted">v1.0.0 · Phase 5</p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/85 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 lg:hidden"
            aria-label="Open navigation"
          >
            <Menu className="size-4.5" aria-hidden />
          </button>

          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-foreground">{pageTitle(pathname)}</p>
          </div>

          <div className="ml-auto flex items-center gap-1">
            <Link
              href="/dashboard/projects?new=1"
              className={buttonVariants({ size: "sm", className: "mr-1 hidden sm:inline-flex" })}
            >
              <Plus className="size-3.5" aria-hidden />
              New project
            </Link>
            <ThemeToggle />
            <span className="lg:hidden">
              <UserMenu user={user} compact />
            </span>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>

        <footer className="px-4 pb-6 text-[11px] text-muted sm:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <span>TinyTots AI Studio · v1.0.0</span>
            <span>Phase 5 render &amp; export studio · Local-first · Mock-first AI</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
