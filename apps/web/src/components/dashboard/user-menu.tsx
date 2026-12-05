"use client";

import Link from "next/link";
import { LogOut, Settings, ShieldCheck, UserRound } from "lucide-react";
import { useRef } from "react";
import type { SessionUser } from "@tinytots/shared";
import { getInitials } from "@tinytots/shared";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logoutAction } from "@/features/auth/actions";
import { cn } from "@/lib/utils";

export function UserMenu({
  user,
  compact = false,
  align = "end",
}: {
  user: SessionUser;
  compact?: boolean;
  align?: "start" | "end";
}) {
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <>
      <form ref={formRef} action={logoutAction} className="hidden" aria-hidden />
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "flex items-center gap-2.5 rounded-lg text-left transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring/40",
            compact ? "p-0.5" : "w-full p-1.5",
          )}
          aria-label="Account menu"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-[11px] font-semibold text-accent">
            {getInitials(user.name)}
          </span>
          {!compact ? (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-foreground">{user.name}</span>
              <span className="block truncate text-[11px] text-muted">{user.email}</span>
            </span>
          ) : null}
        </DropdownMenuTrigger>

        <DropdownMenuContent align={align} className="w-60">
          <DropdownMenuLabel>Signed in as</DropdownMenuLabel>
          <div className="px-2.5 pb-2">
            <p className="truncate text-[13px] font-medium text-foreground">{user.name}</p>
            <p className="truncate text-[11px] text-muted">{user.email}</p>
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-0.5 text-[10px] text-muted">
              <UserRound className="size-2.5" aria-hidden />
              {user.role === "ADMIN" ? "Administrator" : "Creator"}
            </span>
          </div>
          <DropdownMenuSeparator />

          <DropdownMenuItem asChild>
            <Link href="/dashboard/settings">
              <Settings className="size-3.5" aria-hidden />
              Settings
            </Link>
          </DropdownMenuItem>

          {user.role === "ADMIN" ? (
            <DropdownMenuItem asChild>
              <Link href="/dashboard/admin">
                <ShieldCheck className="size-3.5" aria-hidden />
                Admin
              </Link>
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="danger"
            onSelect={(event) => {
              event.preventDefault();
              formRef.current?.requestSubmit();
            }}
          >
            <LogOut className="size-3.5" aria-hidden />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
