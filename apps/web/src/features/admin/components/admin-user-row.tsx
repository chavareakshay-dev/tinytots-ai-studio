"use client";

import { useActionState, useEffect } from "react";
import { Save } from "lucide-react";
import type { ActionState } from "@tinytots/shared";
import { getInitials } from "@tinytots/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { updateUserAccessAction } from "../actions";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  roleLabel: string;
  statusLabel: string;
  joined: string;
  projectCount: number;
  isSelf: boolean;
  plan: string;
};

export function AdminUserRow({ user }: { user: AdminUser }) {
  const { toast } = useToast();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    updateUserAccessAction,
    null,
  );

  useEffect(() => {
    if (state?.ok) {
      toast({ title: "Access updated", description: state.message, tone: "success" });
    } else if (state?.ok === false && state.message) {
      toast({ title: "Could not update access", description: state.message, tone: "error" });
    }
  }, [state, toast]);

  return (
    <tr className="border-t border-border align-middle">
      <td className="px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-[10px] font-semibold text-muted">
            {getInitials(user.name)}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-[13px] font-medium text-foreground">{user.name}</p>
              {user.isSelf ? <Badge tone="accent">You</Badge> : null}
            </div>
            <p className="truncate text-[11px] text-muted">{user.email}</p>
          </div>
        </div>
      </td>

      <td className="px-4 py-3">
        <div className="flex gap-1.5">
          <Badge tone={user.role === "ADMIN" ? "primary" : "neutral"}>{user.roleLabel}</Badge>
          <Badge tone={user.status === "ACTIVE" ? "success" : "danger"}>{user.statusLabel}</Badge>
        </div>
      </td>

      <td className="hidden px-4 py-3 text-[11px] text-muted md:table-cell">
        {user.joined}
        <span className="mt-0.5 block text-[10px]">{user.projectCount} projects</span>
      </td>

      <td className="px-4 py-3">
        {user.isSelf ? (
          <p className="text-[11px] text-muted">Manage your own access from another admin account.</p>
        ) : (
          <form action={formAction} className="flex flex-wrap items-center gap-1.5">
            <input type="hidden" name="userId" value={user.id} />
            <Select
              name="role"
              defaultValue={user.role}
              aria-label={`Role for ${user.name}`}
              className="h-8 w-auto min-w-24 text-xs"
            >
              <option value="USER">User</option>
              <option value="ADMIN">Admin</option>
            </Select>
            <Select
              name="status"
              defaultValue={user.status}
              aria-label={`Status for ${user.name}`}
              className="h-8 w-auto min-w-28 text-xs"
            >
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </Select>
            <Select
              name="plan"
              defaultValue={user.plan}
              aria-label={`Plan for ${user.name}`}
              className="h-8 w-auto min-w-24 text-xs"
            >
              <option value="FREE">Free</option>
              <option value="CREATOR">Creator</option>
              <option value="STUDIO">Studio</option>
            </Select>
            <Button type="submit" size="sm" intent="secondary" disabled={pending}>
              <Save className="size-3" aria-hidden />
              {pending ? "Saving…" : "Save"}
            </Button>
          </form>
        )}
        {state?.ok === false && state.fieldErrors ? (
          <p className="mt-1 text-[10px] text-danger" role="alert">
            {Object.values(state.fieldErrors)[0]}
          </p>
        ) : null}
      </td>
    </tr>
  );
}
