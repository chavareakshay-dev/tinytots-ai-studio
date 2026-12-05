"use client";

import { useActionState } from "react";
import type { ActionState } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteProjectAction } from "../actions";

function DeleteProjectForm({
  projectId,
  onCancel,
}: {
  projectId: string;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    deleteProjectAction,
    null,
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="projectId" value={projectId} />
      <Alert tone="danger" title="This removes the project from your workspace">
        The record is soft-deleted so it can be recovered by an administrator. Generated media is
        not deleted automatically.
      </Alert>
      {state?.ok === false && state.message ? (
        <p className="text-xs text-danger" role="alert">
          {state.message}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" intent="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" intent="danger" disabled={pending}>
          {pending ? "Deleting…" : "Delete project"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DeleteProjectDialog({
  projectId,
  projectTitle,
  open,
  onOpenChange,
}: {
  projectId: string;
  projectTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete “{projectTitle}”?</DialogTitle>
          <DialogDescription>
            This action takes effect immediately. You will return to the project list.
          </DialogDescription>
        </DialogHeader>
        <DeleteProjectForm projectId={projectId} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
