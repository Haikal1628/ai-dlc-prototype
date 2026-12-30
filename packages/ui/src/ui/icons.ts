/**
 * The console's icon vocabulary: one Hugeicons (Stroke Rounded, free) icon per meaning, used everywhere that
 * meaning appears (console UI standard §1, spec §3.6). Render with `<Icon icon={…} />` from `./icon`.
 * This is the only module that imports @hugeicons/core-free-icons (architecture test); named re-exports keep
 * every icon tree-shakeable, so a route only ships the icons it renders. Add a meaning here before using a new
 * icon, and reuse an existing meaning rather than picking a second glyph for it.
 */
import type { IconData } from "./icon";

export {
  // Navigation / sections
  DashboardSquare01Icon as OverviewIcon,
  CubeIcon as FleetIcon, // Fleet, a managed item (palette result, empty states)
  ComputerTerminal01Icon as SessionsIcon, // Sessions, session lists, "No sessions"
  SparklesIcon as AiUsageIcon,
  SparklesIcon as SuggestedIcon, // a value the system suggested (a form field filled from the data, Field `suggested`)
  Globe02Icon as InternetIcon, // Internet, internet access (tile, chart panels, empty states)
  Analytics01Icon as ReportsIcon, // Usage reports
  HierarchySquare01Icon as InfraIcon, // Infra, topology
  Notification03Icon as AlertsIcon, // Alerts & SLOs, "No alerts firing"
  Task01Icon as LogIcon, // Logs and history lists
  UserMultiple02Icon as UsersIcon, // People (tiles, panels, column headers)
  UserListIcon as AllUsersIcon, // Nav child: all users
  UserCheck01Icon as ActiveUserIcon, // Nav child: active users
  UserBlock01Icon as InactiveUserIcon, // Nav child: inactive users
  LayoutThreeColumnIcon as ColumnsIcon, // A table's column chooser (ColumnsMenu)
  FilterHorizontalIcon as FilterIcon, // Shared module filter launcher
  KeyboardIcon as ShortcutsIcon, // Keyboard shortcuts (account menu, palette)
  Bookmark02Icon as ViewsIcon, // Saved list views (SavedViewsMenu)

  // Metrics
  CpuIcon,
  RamMemoryIcon as RamIcon,
  HardDriveIcon as DiskIcon, // Home disk, free on /data
  DashboardSpeed02Icon as GaugeIcon, // Load, current usage, budget and quota
  ArrowDataTransferVerticalIcon as NetworkIcon, // Network traffic
  BotIcon as AiRequestsIcon, // AI requests (tile, recent requests, "No requests")
  AlertCircleIcon as FailedIcon, // Failed requests, inline form errors
  ArrowUpToLineIcon as InputTokensIcon,
  ArrowDownToLineIcon as OutputTokensIcon,
  Coins01Icon as TokensIcon,
  SecurityBlockIcon as DeniedIcon, // Denied access, frequently denied domains
  CheckListIcon as AllowlistIcon, // Internet allowlist (panel, empty state)
  CheckmarkCircle02Icon as SuccessIcon, // Allowed access, all clear, success toast
  PercentIcon as ShareIcon, // Denied share
  ServerStack01Icon as ComponentsIcon, // Infra components, infra health
  Target03Icon as TargetIcon, // Monitoring targets
  Award01Icon as TopIcon, // Top developers
  LeftToRightListNumberIcon as RankedListIcon, // Top denied domains, horizontal-bar rankings
  Clock01Icon as TimeIcon,
  UserIcon as PersonIcon, // Less text (PRD 0.57): a person, in a count or an actor kind
  BotIcon as AgentIcon, // Less text (PRD 0.57): an AI agent, in a count or an actor kind
  ComputerIcon as SystemIcon, // Less text (PRD 0.57): the system as an actor kind
  LockIcon, // See the work (PRD 0.59): a locked acceptance test
  SourceCodeIcon as CodeIcon, // See the work: the change view
  Activity01Icon as ActivityIcon,
  BulbIcon as InsightIcon,
  GitBranchIcon as BranchIcon, // Git branch of a repository (Fleet Working on, Projects, Activity review)
  GitCommitIcon as CommitIcon, // Commits
  Folder01Icon as FolderIcon, // Repositories, AI sessions outside a repository, projects (nav, list, empty states)
  Calendar03Icon as CalendarIcon, // Activity review period
  PrinterIcon as PrintIcon,
  PencilEdit02Icon as EditIcon, // Edit an About summary
  RotateLeftIcon as ResetIcon, // Reset to the automatic summary
  ViewOffIcon as HideIcon, // Hide a repository from reviews, hide a shown password
  ViewIcon as ShowIcon, // Show a masked password

  // Charts
  ChartColumnIcon as ColumnChartIcon,
  ChartLineData01Icon as LineChartIcon,
  PieChartIcon,
  GridViewIcon as HeatmapIcon,

  // Status and feedback
  Alert02Icon as WarningIcon,
  InformationCircleIcon as InfoIcon,
  CancelCircleIcon as ErrorIcon, // Error toast
  SecurityCheckIcon as SecureIcon, // Security settings, two-factor authentication
  Loading03Icon as SpinnerIcon, // Animate with `motion-safe:animate-spin`
  FileUnknownIcon as NotFoundIcon,

  // Actions and controls
  Search01Icon as SearchIcon,
  SearchRemoveIcon as NoResultsIcon,
  RefreshIcon, // Refresh, reload, try again
  Download04Icon as ExportIcon,
  Upload01Icon as UploadIcon,
  File02Icon as FileIcon,
  Delete02Icon as RemoveIcon,
  Link01Icon as ForceMatchIcon, // Force match: items matched across a difference
  MoneyRemove01Icon as WriteOffIcon, // Write off an amount
  UserCheck01Icon as TakeIcon, // Take an item: it becomes yours
  UserArrowLeftRightIcon as AssignIcon, // Assign an item to someone
  HourglassIcon as WaitIcon, // Mark an item as waiting on someone outside
  InvestigationIcon as InvestigateIcon, // Mark an item as being investigated (not search)
  PlusSignIcon as AddIcon, // The create intent (variant="create"): a record, a row, a condition, an item
  LinkSquare02Icon as ExternalLinkIcon,
  Copy01Icon as CopyIcon,
  Tick02Icon as CheckIcon,
  Image01Icon as ImageIcon, // An image file before its preview loads
  Cancel01Icon as CloseIcon,
  MinusSignIcon as NoneIcon, // Nothing on this side (a dash), e.g. a result row with no record on a side
  MoreHorizontalIcon as MoreIcon,
  CommandLineIcon as CommandsIcon,
  Key01Icon as KeyIcon,
  IdCardIcon as IdentityIcon,
  Layers01Icon as SurfacesIcon,
  Moon02Icon as ThemeDarkIcon,
  Sun03Icon as ThemeLightIcon,
  Logout01Icon as SignOutIcon,
  ArrowUp02Icon as ArrowUpIcon, // Delta up, sort ascending
  ArrowDown02Icon as ArrowDownIcon, // Delta down, sort descending
  ArrowRight02Icon as ArrowRightIcon, // "Go to page" links
  Flag02Icon as FlagIcon, // Request detail v2: the Request step
  CheckListIcon as TriageIcon, // Request detail v2: the Triage step
  ComputerTerminal01Icon as TerminalIcon, // Request detail v2: the Checks step
  Shield02Icon as ShieldIcon, // Request detail v2: the QA step; Activity's "Verified by the system"
  Comment01Icon as CommentIcon, // Request detail v2: Activity's "Agent explanation"
  ArrowLeft02Icon as ArrowLeftIcon, // Back to the list a detail page came from
  ArrowDown01Icon as ChevronDownIcon,
  ArrowLeft01Icon as ChevronLeftIcon,
  ArrowRight01Icon as ChevronRightIcon,
  ArrowLeftDoubleIcon as ChevronsLeftIcon, // First page
  ArrowRightDoubleIcon as ChevronsRightIcon, // Last page
  UnfoldMoreIcon as ChevronsUpDownIcon, // Unsorted column, account switcher
  PanelLeftOpenIcon as SidebarCollapseIcon, // Hugeicons names are the reverse of Lucide's: this glyph points left
  PanelLeftCloseIcon as SidebarExpandIcon, // …and this one points right
  Menu01Icon as MenuIcon, // Open the navigation drawer (phone top bar)
  DragDropVerticalIcon as DragHandleIcon, // Drag a row to reorder it (SortableList's grip)
  CircleIcon as DotIcon, // Radio item indicator (filled with `fill-current`)
  // The AI-DLC roles on See the work's role rail (PRD 0.66): one glyph per role, the same in the header's avatar.
  Search01Icon as RoleBusinessAnalystIcon, // Business Analyst: a magnifier
  File02Icon as RoleSystemAnalystIcon, // System Analyst: a document
  Layers01Icon as RoleArchitectIcon, // Solution Architect: layers
  PencilEdit02Icon as RoleDesignerIcon, // UI/UX Designer: a pen
  FlaskConicalIcon as RoleTestAutomationIcon, // QA Automation Engineer: a flask
  SourceCodeIcon as RoleEngineerIcon, // Software Engineer: </>
  SecurityCheckIcon as RoleSecurityIcon, // Security Engineer: a shield
  CheckListIcon as RoleQaIcon, // QA Engineer: a checklist
  PowerIcon as StopAiIcon, // the AI-DLC kill switch row in the sidebar (PRD 0.84): stop AI, AI stopped
  ArrowExpand01Icon as FullViewIcon, // the 3D office with nothing over it (Full view)
  ArrowShrink01Icon as ExitFullViewIcon,
  FloorPlanIcon as WholeOfficeIcon, // the 3D office's camera: over everything, or back to following the work
  CenterFocusIcon as FollowWorkIcon,
  PauseIcon, // the 3D office's replay: hold it, go on
  PlayIcon,
  CubeIcon as OfficeIcon, // the AI-DLC sidebar row into the 3D office (PRD 0.93): View in 3D
  Settings02Icon as SettingsIcon, // the Admin group's Settings menu (Q12, PRD "Area admin"): ground rules, AI helpers, kill switch
} from "@hugeicons/core-free-icons";

/*
 * The AI-DLC menu icons (PRD 0.77, mockup `.superpowers/scratch/review/sidebar-ikon/sidebar-v2.html`): drawn here, not
 * Hugeicons. Two-tone: a thin fill (`nav-f`) under 1.6-wide rounded lines (1.3 px at the menu's 20 px, PRD 1.14), rounded like logo
 * v2. Their part classes carry the hover motion in `base.css` ("Sidebar menu icons"); colour stays `currentColor`.
 */
const LINE = { stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const TINT = { fill: "currentColor", className: "nav-f" } as const;

/** Home: four tiles that spread apart. */
export const NavHomeIcon: IconData = [
  ["rect", { ...TINT, x: 3, y: 3, width: 8, height: 8, rx: 2.5, className: "nav-f nav-t1", key: "f1" }],
  ["rect", { ...LINE, x: 3, y: 3, width: 8, height: 8, rx: 2.5, className: "nav-t1", key: "s1" }],
  ["rect", { ...LINE, x: 13, y: 3, width: 8, height: 8, rx: 4, className: "nav-t2", key: "s2" }],
  ["rect", { ...LINE, x: 3, y: 13, width: 8, height: 8, rx: 4, className: "nav-t3", key: "s3" }],
  ["rect", { ...TINT, x: 13, y: 13, width: 8, height: 8, rx: 2.5, className: "nav-f nav-t4", key: "f4" }],
  ["rect", { ...LINE, x: 13, y: 13, width: 8, height: 8, rx: 2.5, className: "nav-t4", key: "s4" }],
];
/** Decisions: a ring whose tick draws itself; the logo's decision dot (`nav-dot`) shows while something waits. */
export const NavDecisionsIcon: IconData = [
  ["circle", { ...TINT, cx: 12, cy: 12, r: 9, className: "nav-f nav-ring", key: "f" }],
  ["circle", { ...LINE, cx: 12, cy: 12, r: 9, className: "nav-ring", key: "s" }],
  ["path", { ...LINE, d: "M8 12.5l2.8 2.8L16.2 9.8", pathLength: 1, className: "nav-tick", key: "t" }],
  ["circle", { cx: 19.5, cy: 4.5, r: 3, className: "nav-dot", key: "d" }],
];
/** Requests: a clipboard whose lines are written in. */
export const NavRequestsIcon: IconData = [
  ["rect", { ...TINT, x: 4.5, y: 4, width: 15, height: 17, rx: 3.5, key: "f" }],
  ["path", { ...LINE, d: "M8.5 4H8a3.5 3.5 0 0 0-3.5 3.5v10A3.5 3.5 0 0 0 8 21h8a3.5 3.5 0 0 0 3.5-3.5v-10A3.5 3.5 0 0 0 16 4h-.5", key: "b" }],
  ["rect", { ...LINE, x: 8.5, y: 2.5, width: 7, height: 3.5, rx: 1.5, key: "c" }],
  ["path", { ...LINE, d: "M8.5 11.5h7", className: "nav-l1", key: "l1" }],
  ["path", { ...LINE, d: "M8.5 15.5h4.5", className: "nav-l2", key: "l2" }],
];
const PAGE = "M6 3.5h8.2L19 8.3V18a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18V4.5a1 1 0 0 1 1-1z";
/** Planning (PRD 1.53): a page with a folded corner whose lines are written in. */
export const NavPlansIcon: IconData = [
  ["path", { ...TINT, d: PAGE, key: "f" }],
  ["path", { ...LINE, d: PAGE, key: "b" }],
  ["path", { ...LINE, d: "M14 3.8V8.5h4.7", key: "c" }],
  ["path", { ...LINE, d: "M8.5 13h7", className: "nav-l1", key: "l1" }],
  ["path", { ...LINE, d: "M8.5 16.5h4.5", className: "nav-l2", key: "l2" }],
];
const SHIELD = "M12 3.2 19 5.8v5.4c0 4.4-2.8 7.6-7 9.6-4.2-2-7-5.2-7-9.6V5.8z";
/** Security: a shield whose tick draws in. */
export const NavSecurityIcon: IconData = [
  ["path", { ...TINT, d: SHIELD, key: "f" }],
  ["path", { ...LINE, d: SHIELD, key: "b" }],
  ["path", { ...LINE, d: "M8.8 12l2.2 2.2 4.2-4.4", className: "nav-l1", key: "l1" }],
];
const FOLDER = "M3 8a2.5 2.5 0 0 1 2.5-2.5h3.6l2 2h7.4A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z";
/** Projects: a folder whose lid opens. */
export const NavProjectsIcon: IconData = [
  ["path", { ...TINT, d: FOLDER, key: "f" }],
  ["path", { ...LINE, d: FOLDER, key: "s" }],
  ["path", { ...LINE, d: "M3 11h18", className: "nav-lid", key: "l" }],
];
/** NOW in the sidebar (PRD 1.14): one ring each; play, clock hands and pause tell Running, Queued and Paused apart. */
const ring = (d: string, part: string): IconData => [
  ["circle", { ...TINT, cx: 12, cy: 12, r: 9, key: "f" }],
  ["circle", { ...LINE, cx: 12, cy: 12, r: 9, key: "s" }],
  ["path", { ...LINE, d, className: part, key: "p" }],
];
export const NavRunningIcon = ring("M10.2 8.6l5 3.4-5 3.4z", "nav-play");
export const NavQueuedIcon = ring("M12 7.5V12l3 2", "nav-hand");
export const NavPausedIcon = ring("M10 9v6M14 9v6", "nav-bars");
/** View in 3D: a cube whose lid lifts. */
export const NavOfficeIcon: IconData = [
  ["path", { ...TINT, d: "M12 3l8 4.5v9L12 21l-8-4.5v-9z", key: "f" }],
  ["path", { ...LINE, d: "M12 3l8 4.5v9L12 21l-8-4.5v-9z", key: "s" }],
  ["path", { ...LINE, d: "M4 7.5l8 4.5 8-4.5M12 12v9", className: "nav-cube", key: "c" }],
];
/** Stop AI: a power sign whose line presses in. */
export const NavStopIcon: IconData = [
  ["path", { ...TINT, d: "M7 6.3a8 8 0 1 0 10 0z", key: "f" }],
  ["path", { ...LINE, d: "M7 6.3a8 8 0 1 0 10 0", key: "s" }],
  ["path", { ...LINE, d: "M12 3v8", className: "nav-press", key: "p" }],
];
const BUBBLE = "M4 6.5A3.5 3.5 0 0 1 7.5 3h9A3.5 3.5 0 0 1 20 6.5v7a3.5 3.5 0 0 1-3.5 3.5H11l-4.5 4v-4A3 3 0 0 1 4 14z";
/** Help: a question bubble that nods. */
export const NavHelpIcon: IconData = [
  ["path", { ...TINT, d: BUBBLE, className: "nav-f nav-bub", key: "f" }],
  ["path", { ...LINE, d: BUBBLE, className: "nav-bub", key: "s" }],
  ["path", { ...LINE, d: "M10 8.3a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.4", className: "nav-bub", key: "q" }],
  ["circle", { fill: "currentColor", cx: 12, cy: 14, r: 1.1, className: "nav-bub", key: "o" }],
];
