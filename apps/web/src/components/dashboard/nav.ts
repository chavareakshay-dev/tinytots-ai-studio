import {
  Clapperboard,
  CreditCard,
  Film,
  FolderKanban,
  Image as ImageIcon,
  LayoutDashboard,
  Map,
  Mic2,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  soon?: boolean;
  adminOnly?: boolean;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
      { label: "Projects", href: "/dashboard/projects", icon: FolderKanban },
    ],
  },
  {
    label: "Studio",
    items: [
      { label: "Characters", href: "/dashboard/characters", icon: Users },
      { label: "Images", href: "/dashboard/images", icon: ImageIcon },
      { label: "Voice", href: "/dashboard/voice", icon: Mic2 },
      { label: "Editor", href: "/dashboard/editor", icon: Clapperboard },
      { label: "Renders", href: "/dashboard/renders", icon: Film },
      { label: "Plan & usage", href: "/dashboard/billing", icon: CreditCard },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Roadmap", href: "/dashboard/roadmap", icon: Map },
      { label: "Settings", href: "/dashboard/settings", icon: Settings },
      { label: "Admin", href: "/dashboard/admin", icon: ShieldCheck, adminOnly: true },
    ],
  },
];

export function pageTitle(pathname: string): string {
  if (pathname === "/dashboard") return "Overview";
  if (pathname === "/dashboard/projects") return "Projects";
  if (pathname.startsWith("/dashboard/projects/")) return "Project";
  if (pathname === "/dashboard/characters") return "Characters";
  if (pathname === "/dashboard/images") return "Images";
  if (pathname === "/dashboard/voice") return "Voice";
  if (pathname === "/dashboard/editor") return "Timeline";
  if (pathname === "/dashboard/renders") return "Renders";
  if (pathname === "/dashboard/billing") return "Plan & usage";
  if (pathname === "/dashboard/settings") return "Settings";
  if (pathname === "/dashboard/admin") return "Admin";
  if (pathname === "/dashboard/roadmap") return "Roadmap";
  return "Studio";
}
