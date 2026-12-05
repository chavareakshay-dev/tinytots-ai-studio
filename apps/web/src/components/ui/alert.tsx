import { CheckCircle2, CircleAlert, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES = {
  info: {
    icon: Info,
    className: "border-border bg-surface-muted text-foreground",
    iconClassName: "text-accent",
  },
  success: {
    icon: CheckCircle2,
    className: "border-success/25 bg-success-soft text-foreground",
    iconClassName: "text-success",
  },
  warning: {
    icon: TriangleAlert,
    className: "border-warning/30 bg-warning-soft text-foreground",
    iconClassName: "text-warning",
  },
  danger: {
    icon: CircleAlert,
    className: "border-danger/25 bg-danger-soft text-foreground",
    iconClassName: "text-danger",
  },
} as const;

export type AlertTone = keyof typeof TONES;

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: AlertTone;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const config = TONES[tone];
  const Icon = config.icon;

  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-lg border p-3.5 text-sm", config.className, className)}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", config.iconClassName)} aria-hidden />
      <div className="space-y-1">
        {title ? <p className="text-[13px] font-semibold text-foreground">{title}</p> : null}
        <div className="text-[13px] leading-relaxed text-muted">{children}</div>
      </div>
    </div>
  );
}
