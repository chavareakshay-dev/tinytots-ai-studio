import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("size-8 shrink-0", className)}
      role="img"
      aria-label="TinyTots AI Studio logo"
    >
      <rect width="32" height="32" rx="10" fill="#DF5F3C" />
      <circle cx="10" cy="9.5" r="2" fill="#F6C445" />
      <path
        d="M13.2 10.6v10.8c0 .9 1 1.4 1.7 1l9.1-5.5c.7-.4.7-1.4 0-1.8l-9.1-5.5c-.7-.4-1.7.1-1.7 1Z"
        fill="#FFF8F2"
      />
    </svg>
  );
}

export function Logo({
  className,
  showWordmark = true,
  href = "/",
}: {
  className?: string;
  showWordmark?: boolean;
  href?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2.5 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
      aria-label="TinyTots AI Studio home"
    >
      <LogoMark />
      {showWordmark ? (
        <span className="flex items-baseline gap-1.5">
          <span className="text-[15px] font-semibold tracking-tight text-foreground">TinyTots</span>
          <span className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
            AI Studio
          </span>
        </span>
      ) : null}
    </Link>
  );
}
