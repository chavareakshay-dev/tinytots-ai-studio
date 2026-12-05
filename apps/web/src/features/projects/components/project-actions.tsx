"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { duplicateProjectAction } from "../actions";
import { DeleteProjectDialog } from "./delete-project-dialog";

export function DuplicateProjectButton({ projectId }: { projectId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      intent="secondary"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const formData = new FormData();
          formData.set("projectId", projectId);
          const result = await duplicateProjectAction(null, formData);
          if (result.ok) {
            toast({ title: "Duplicated", description: result.message, tone: "success" });
            router.refresh();
          } else {
            toast({
              title: "Could not duplicate",
              description: result.message ?? "Please try again.",
              tone: "error",
            });
          }
        })
      }
    >
      <Copy className="size-3.5" aria-hidden />
      {pending ? "Duplicating…" : "Duplicate"}
    </Button>
  );
}

export function DeleteProjectButton({
  projectId,
  projectTitle,
}: {
  projectId: string;
  projectTitle: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button intent="danger-ghost" size="sm" onClick={() => setOpen(true)}>
        <Trash2 className="size-3.5" aria-hidden />
        Delete
      </Button>
      <DeleteProjectDialog
        projectId={projectId}
        projectTitle={projectTitle}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
