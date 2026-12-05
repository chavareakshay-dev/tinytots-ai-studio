import { Badge } from "@/components/ui/badge";
import { PROJECT_STATUS_LABELS, type ProjectStatus } from "@tinytots/shared";

const TONES: Record<ProjectStatus, "neutral" | "primary" | "success" | "outline"> = {
  DRAFT: "neutral",
  IN_PROGRESS: "primary",
  COMPLETED: "success",
  ARCHIVED: "outline",
};

export function ProjectStatusBadge({ status }: { status: string }) {
  const known = (Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).includes(
    status as ProjectStatus,
  );
  const key = known ? (status as ProjectStatus) : "DRAFT";

  return (
    <Badge tone={TONES[key]} size="sm">
      <span
        className={
          key === "IN_PROGRESS"
            ? "size-1.5 rounded-full bg-primary"
            : key === "COMPLETED"
              ? "size-1.5 rounded-full bg-success"
              : key === "ARCHIVED"
                ? "size-1.5 rounded-full bg-border-strong"
                : "size-1.5 rounded-full bg-muted"
        }
        aria-hidden
      />
      {known ? PROJECT_STATUS_LABELS[key] : status}
    </Badge>
  );
}
