import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { BranchIcon, ColumnChartIcon, ExternalLinkIcon, FileIcon, IdentityIcon, KeyIcon, LogIcon, NavDecisionsIcon, NavHelpIcon, NavHomeIcon, NavPlansIcon, NavProjectsIcon, NavRequestsIcon, NavSecurityIcon, OverviewIcon, SecureIcon, SessionsIcon, SettingsIcon, SuccessIcon, SurfacesIcon, UsersIcon } from "@starterkit/ui/ui/icons";
import { cn } from "@starterkit/ui/lib/cn";
import type { NavIcon } from "@/lib/shared/nav";

const MAP = {
  // The AI-DLC menu items draw their own two-tone icons (PRD 0.77); the starter's keep Hugeicons.
  insights: ColumnChartIcon, home: NavHomeIcon, decisions: NavDecisionsIcon, requests: NavRequestsIcon, plans: NavPlansIcon, security: NavSecurityIcon, help: NavHelpIcon, projects: NavProjectsIcon,
  dashboard: OverviewIcon, users: UsersIcon, roles: KeyIcon, permissions: SecureIcon, activity: LogIcon, signin: SessionsIcon,
  ds: SurfacesIcon, profile: IdentityIcon, members: UsersIcon, integrations: ExternalLinkIcon, approvals: SuccessIcon, workflows: BranchIcon, reports: FileIcon, mappings: BranchIcon, settings: SettingsIcon,
} as const satisfies Record<NavIcon, IconData>;

const TWO_TONE: ReadonlySet<NavIcon> = new Set(["home", "decisions", "requests", "plans", "security", "projects", "help"]);

/**
 * 16 px stroke-1.5 nav icon; nothing for a nav child without one. A two-tone AI-DLC icon keeps its own 1.6 line (PRD 1.14) and
 * names itself (`nav-glyph nav-<icon>`) for its motion in base.css.
 */
export function NavGlyph({ icon, className, duo }: { icon?: NavIcon; className?: string; /** The AI-DLC sidebar: a stock icon drawn in the same two-tone style (PRD 1.14). */ duo?: boolean }) {
  if (!icon) return null;
  const own = TWO_TONE.has(icon);
  return <Icon icon={MAP[icon]} strokeWidth={own || duo ? 1.6 : undefined} className={cn(own ? `nav-glyph nav-${icon}` : duo && "nav-glyph nav-duo", className ?? "size-4")} />;
}
