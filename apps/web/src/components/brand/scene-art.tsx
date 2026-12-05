import { cn } from "@/lib/utils";

type SceneVariant = "meadow" | "space" | "ocean";

/**
 * Original, lightweight flat illustrations used for the marketing preview and
 * empty states. They are decorative, not AI output.
 */
export function SceneArt({
  variant = "meadow",
  className,
}: {
  variant?: SceneVariant;
  className?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-lg", className)} aria-hidden>
      {variant === "meadow" ? <Meadow /> : variant === "space" ? <Space /> : <Ocean />}
    </div>
  );
}

function Meadow() {
  return (
    <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <rect width="320" height="180" fill="#FCE9D6" />
      <circle cx="246" cy="46" r="24" fill="#F6C445" />
      <path d="M0 122C48 100 92 112 140 122s92 14 180-4v62H0Z" fill="#DCEBDF" />
      <path d="M0 144c62-18 112-6 168 2s98 4 152-8v42H0Z" fill="#C9DFCB" />
      <g transform="translate(74 92)">
        <rect x="10" y="26" width="30" height="34" rx="14" fill="#DF5F3C" />
        <circle cx="25" cy="18" r="14" fill="#F7D9C9" />
        <circle cx="20" cy="18" r="2" fill="#43302A" />
        <circle cx="30" cy="18" r="2" fill="#43302A" />
        <path d="M21 23c2 2 6 2 8 0" stroke="#43302A" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <circle cx="9" cy="40" r="4" fill="#F7D9C9" />
        <circle cx="41" cy="40" r="4" fill="#F7D9C9" />
      </g>
      <g stroke="#2C6A5E" strokeWidth="3" strokeLinecap="round">
        <path d="M254 132v-28" />
        <path d="M254 112c-10 0-14-8-14-8s10-2 14 8Z" fill="#2C6A5E" />
        <path d="M254 118c10 0 14-8 14-8s-10-2-14 8Z" fill="#2C6A5E" />
      </g>
      <g fill="#FFFFFF" opacity="0.75">
        <ellipse cx="196" cy="34" rx="20" ry="9" />
        <ellipse cx="212" cy="30" rx="13" ry="8" />
      </g>
    </svg>
  );
}

function Space() {
  return (
    <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <rect width="320" height="180" fill="#1F2A44" />
      <g fill="#F4EFE8">
        <circle cx="42" cy="30" r="1.6" />
        <circle cx="94" cy="18" r="1.2" />
        <circle cx="158" cy="38" r="1.8" />
        <circle cx="268" cy="24" r="1.3" />
        <circle cx="296" cy="70" r="1.8" />
        <circle cx="60" cy="78" r="1.2" />
        <circle cx="132" cy="150" r="1.4" />
        <circle cx="288" cy="146" r="1.5" />
      </g>
      <circle cx="256" cy="128" r="34" fill="#2F6F62" />
      <path d="M238 108c10-10 27-10 36 0" stroke="#7DB9AA" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.7" />
      <g transform="translate(96 44) rotate(-12)">
        <path d="M28 0c14 12 20 34 20 58H8C8 34 14 12 28 0Z" fill="#F4EFE8" />
        <circle cx="28" cy="30" r="9" fill="#DF5F3C" />
        <path d="M8 40 0 62l14-6Z" fill="#DF5F3C" />
        <path d="M48 40l8 22-14-6Z" fill="#DF5F3C" />
        <path d="M18 58h20l-4 18h-12Z" fill="#F6C445" />
        <path d="M26 76c0 8 6 12 2 20 8-6 10-12 8-20Z" fill="#F6C445" />
      </g>
    </svg>
  );
}

function Ocean() {
  return (
    <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <rect width="320" height="180" fill="#E4EEF4" />
      <circle cx="64" cy="42" r="20" fill="#F6C445" />
      <path d="M0 118c40-12 72 12 112 0s72 12 112 0 72 12 96 2v60H0Z" fill="#BBD9E6" />
      <path d="M0 138c40-12 72 12 112 0s72 12 112 0 72 12 96 2v40H0Z" fill="#9CC6D9" />
      <g transform="translate(168 74)">
        <path d="M0 24h62l-12 16H14Z" fill="#DF5F3C" />
        <rect x="27" y="-14" width="4" height="40" fill="#43302A" />
        <path d="M31-12 60 16H31Z" fill="#F4EFE8" />
        <path d="M31 8 8 24h23Z" fill="#FFF8F2" opacity="0.85" />
      </g>
      <g fill="#FFFFFF" opacity="0.7">
        <path d="M38 84c8-8 20-8 28 0-9 6-19 6-28 0Z" />
        <path d="M244 58c7-7 17-7 24 0-8 5-16 5-24 0Z" />
      </g>
    </svg>
  );
}
