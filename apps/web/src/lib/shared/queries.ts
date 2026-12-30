// What a screen reads first, as query keys and API URLs: the browser hooks (features/*) and the server prefetch
// (lib/server/prefetch.tsx) both build their keys here, so a server-prefetched query is exactly the one the hook asks
// for and the browser never fetches it again. Pure (no React, no zod).
// Key scheme: the first element is the module that owns the data (users, rbac, me, audit, dashboard, projects, spaces), then what
// identifies the read (a table's URL, "detail" + id, …), so invalidating a module's key refreshes all of it.
import { appDate } from "@starterkit/ui/lib/format";
import { isTimeExpression, resolveTimeRange } from "@starterkit/ui/lib/time-range";
import { ACTIVITY_ID_PATTERN } from "@starterkit/shared/audit-investigation";
import { ACTIVITY_SORTS, AUDIT_RANGES, AUTH_LOG_SORTS, presetRange, rangeProblem } from "@starterkit/shared/audit";
import { APPROVAL_SORTS, CALL_SORTS, CONNECTOR_SORTS, PERMISSION_SORTS, WORKFLOW_SORTS, PROJECT_SORTS, ROLE_SORTS, SESSION_SORTS, SPACE_MEMBER_SORTS, USER_SORTS } from "@starterkit/shared/paging";
import { MODULES } from "@starterkit/shared/permissions";
import { STAGES } from "@starterkit/shared/aidlc/stages";
import { DECISION_WEEKS, type DecisionWeeks } from "@starterkit/shared/aidlc/admin-decisions";
import type { InsightsState } from "./admin-insights-state";
import { timeRange } from "./time-controls";
import { type FilterParser, isoDate, multiChoice, oneOf, type TableSpec, type TableState, text } from "./table-state";

/** A server-driven table: query-key prefix, API path, URL state spec, and (optionally) URL filters → API params. */
export type TableDef<F extends Record<string, string>> = {
  key: string; path: `/api/${string}`; spec: TableSpec<F>; transient?: readonly string[]; rawFilters?: readonly string[]; params?: (filters: F) => Record<string, string>;
  edit?: (source: URLSearchParams, patch: Partial<TableState<F>>) => URLSearchParams | null;
  /** The list answers its filter counts at `${path}/facets` (useTableQuery's `facets`; FacetsDto). */
  facets?: true;
};
export type NoFilters = Record<never, string>;

export const DASHBOARD_KEY = ["dashboard"] as const;
export function dashboardRead(sp: Pick<URLSearchParams, "get">) {
  if (!sp.get("range") && !sp.get("from") && !sp.get("to") && !sp.get("start") && !sp.get("end")) return { key: DASHBOARD_KEY, path: "/api/dashboard" };
  const { params } = timeRange(sp);
  const path = `/api/dashboard?${new URLSearchParams(params)}`;
  return { key: [...DASHBOARD_KEY, path], path };
}

/** The signed-in user; own sessions live under the same prefix, so one invalidation refreshes both. */
export const ME_KEY = ["me"] as const;
export const SESSIONS_SPEC: TableSpec<NoFilters> = { sorts: SESSION_SORTS, defaultSort: "-lastSeenAt", filters: {} };
export const MY_SESSIONS: TableDef<NoFilters> = { key: ME_KEY[0], path: "/api/me/sessions", spec: SESSIONS_SPEC };
/**
 * The signed-in user's trusted devices: at most 5 per user, so one page of 15 holds them all; under "me", so a
 * password change or 2FA change refreshes it too.
 */
export const MY_DEVICES = { key: [...ME_KEY, "devices"] as const, url: "/api/me/devices?pageSize=15" };
/** The signed-in user's saved views of list page `path` (at most 20, so one page of 25 holds them all). */
export const savedViews = (path: string) => ({ key: [...ME_KEY, "views", path] as const, url: `/api/me/views?${new URLSearchParams({ path, pageSize: "25" })}` });

export const USERS_KEY = ["users"] as const;
export const USER_STATUSES = ["", "active", "inactive"] as const;
export type UserFilters = { q: string; role: string; status: string };
export const USERS: TableDef<UserFilters> = {
  facets: true,
  key: USERS_KEY[0], path: "/api/users",
  spec: { sorts: USER_SORTS, defaultSort: "name", search: ["q"], filters: { q: text(200), role: multiChoice(), status: multiChoice() } },
};
export const userDetail = (id: string) => ({ key: [...USERS_KEY, "detail", id] as const, url: `/api/users/${encodeURIComponent(id)}` });
export const userSessions = (id: string): TableDef<NoFilters> => ({ key: USERS_KEY[0], path: `/api/users/${encodeURIComponent(id)}/sessions`, spec: SESSIONS_SPEC });
/** A user's trusted devices: at most 5, one page of 15. */
export const userDevices = (id: string) => ({ key: [...USERS_KEY, "devices", id] as const, url: `/api/users/${encodeURIComponent(id)}/devices?pageSize=15` });
/** Role pickers ask for one page of 100 (name A–Z), or the roles matching `q`. */
export const roleOptions = (q = "", page = 1) => ({
  key: [...USERS_KEY, "roles", q, ...(page === 1 ? [] : [page])] as const, url: `/api/users/roles?${new URLSearchParams({ pageSize: "100", ...(q ? { q } : {}), ...(page === 1 ? {} : { page: String(page) }) })}`,
});
/** Active Superadmins, to know whether one is the last (it can't be deactivated or deleted). */
export const SUPERADMINS = { key: [...USERS_KEY, "superadmins"] as const, url: "/api/users?role=Superadmin&status=active" };

export const RBAC_KEY = ["rbac"] as const;
export const roleUrl = (id: string) => `/api/roles/${encodeURIComponent(id)}`;
export const roleImpact = (id: string) => `${roleUrl(id)}/impact`;
export const roleKey = (id: string) => [...RBAC_KEY, "role", id] as const;
export const ROLES: TableDef<{ q: string }> = {
  key: RBAC_KEY[0], path: "/api/roles", spec: { sorts: ROLE_SORTS, defaultSort: "name", search: ["q"], filters: { q: text(200) } },
};
export const PERMISSION_MODULES = ["", ...MODULES.map((m) => m.key)];
export const PERMISSIONS_TABLE: TableDef<{ q: string; module: string }> = {
  facets: true,
  key: RBAC_KEY[0], path: "/api/permissions",
  spec: { sorts: PERMISSION_SORTS, defaultSort: "module", search: ["q"], filters: { q: text(200), module: multiChoice() } },
};

export const PROJECTS_KEY = ["projects"] as const;
export const PROJECT_STATUSES = ["", "active", "archived"] as const;
export type ProjectFilters = { q: string; status: string };
export const PROJECTS: TableDef<ProjectFilters> = {
  facets: true,
  key: PROJECTS_KEY[0], path: "/api/projects",
  spec: { sorts: PROJECT_SORTS, defaultSort: "name", search: ["q"], filters: { q: text(200), status: multiChoice() } },
};
export const projectDetail = (id: string) => ({ key: [...PROJECTS_KEY, "detail", id] as const, url: `/api/projects/${encodeURIComponent(id)}` });

// Approvals (DEC-052): the inbox, one request, the workflow library and the triggers' bindings, all the approvals module's.
export const APPROVALS_KEY = ["approvals"] as const;
export const REQUEST_STATUS_FILTERS = ["", "pending", "approved", "rejected", "cancelled"] as const;
export type ApprovalFilters = { q: string; status: string; trigger: string; mine: string };
/** The inbox: oldest first; `mine=1` = waiting for the caller's decision. */
export const APPROVALS: TableDef<ApprovalFilters> = {
  facets: true,
  key: APPROVALS_KEY[0], path: "/api/approvals",
  spec: { sorts: APPROVAL_SORTS, defaultSort: "requestedAt", search: ["q"], filters: { q: text(200), status: multiChoice(), trigger: multiChoice(), mine: oneOf(["", "1"], "") } },
};
export const approvalRequest = (id: string) => ({ key: [...APPROVALS_KEY, "request", id] as const, url: `/api/approval-requests/${encodeURIComponent(id)}` });
export const WORKFLOWS: TableDef<{ q: string }> = {
  key: APPROVALS_KEY[0], path: "/api/workflows", spec: { sorts: WORKFLOW_SORTS, defaultSort: "name", search: ["q"], filters: { q: text(200) } },
};
export const workflowDetail = (id: string) => ({ key: [...APPROVALS_KEY, "workflow", id] as const, url: `/api/workflows/${encodeURIComponent(id)}` });
/** A binding's workflow picker: one page of 100 workflows, name A–Z. */
export const WORKFLOW_OPTIONS = { key: [...APPROVALS_KEY, "workflow-options"] as const, url: "/api/workflows?pageSize=100" };
/** Every registered trigger with its binding (a fixed list, not paged). */
export const APPROVAL_TRIGGERS = { key: [...APPROVALS_KEY, "triggers"] as const, url: "/api/approval-triggers" };
/** Role choices that can be named in a workflow, from the approvals catalog. */
export const WORKFLOW_SPACE_ROLES = [...APPROVALS_KEY, "space-roles"] as const;
export const workflowSpaceRoles = (page: number) => `/api/workflows/space-roles?pageSize=100&page=${page}&sort=name`;
/** Who a workflow's group may name: the first 100 active users, name A–Z. */
export const WORKFLOW_PEOPLE = { key: [...APPROVALS_KEY, "people"] as const, url: "/api/users?pageSize=100&status=active" };

export const SPACES_KEY = ["spaces"] as const;
/** The switcher's list: all the caller's spaces, not the URL state of any table. */
export const spaceOptions = (page = 1) => ({ key: [...SPACES_KEY, "options", ...(page === 1 ? [] : [String(page)])] as const, url: `/api/spaces?pageSize=100${page === 1 ? "" : `&page=${page}`}` });
export const SPACE_ROLE_PAGE_SIZE = 15;
export const spaceRoleOptions = (id: string, q: string, page: number) => ({
  key: [...SPACES_KEY, "role-options", id, q, page] as const,
  url: `/api/spaces/${encodeURIComponent(id)}/roles?${new URLSearchParams({ pageSize: String(SPACE_ROLE_PAGE_SIZE), page: String(page), sort: "name", ...(q ? { q } : {}) })}`,
});
export const spaceDetail = (id: string) => ({ key: [...SPACES_KEY, "detail", id] as const, url: `/api/spaces/${encodeURIComponent(id)}` });
/** One spec object for every space (useTableQuery memoizes on it); `q` matches the name or the username. */
const SPACE_MEMBERS_SPEC: TableSpec<{ q: string }> = { sorts: SPACE_MEMBER_SORTS, defaultSort: "name", search: ["q"], filters: { q: text(200) } };
export const SPACE_MEMBERS = (id: string): TableDef<{ q: string }> => ({ key: SPACES_KEY[0], path: `/api/spaces/${encodeURIComponent(id)}/members`, spec: SPACE_MEMBERS_SPEC });
/** The spaces a user is in, with their roles there (user detail's Spaces panel): one page of 100, name A–Z. */
export const userSpaces = (userId: string) => ({
  key: [...SPACES_KEY, "user", userId] as const, url: `/api/users/${encodeURIComponent(userId)}/spaces?pageSize=100`,
});
/** The first 15 members of a space by name, with the total: the faces in an AI-DLC project's header (PRD 12.4). */
export const spaceMemberFaces = (id: string) => ({
  key: [...SPACES_KEY, "faces", id] as const, url: `/api/spaces/${encodeURIComponent(id)}/members?pageSize=15&sort=name`,
});
/** A space's members matching `q` by name or username, one page of 15: the delegate picker of Mark me away (AI-DLC). */
export const spaceMemberSearch = (id: string, q: string) => ({
  key: [...SPACES_KEY, "memberSearch", id, q] as const, url: `/api/spaces/${encodeURIComponent(id)}/members?${new URLSearchParams({ pageSize: "15", sort: "name", q })}`,
});
/** Add-member picker: one page of 100 users (name A–Z), or those matching `q`, each flagged when already a member. */
export const spaceCandidates = (id: string, q = "") => ({
  key: [...SPACES_KEY, "candidates", id, q] as const,
  url: `/api/spaces/${encodeURIComponent(id)}/candidates?${new URLSearchParams({ pageSize: "100", ...(q ? { q } : {}) })}`,
});

export const AUDIT_KEY = ["audit"] as const;
/** Entry identity is independent of list state; only validated, normalized UUIDs become BFF paths. */
export const activityEntry = (id: string) => ({
  key: [...AUDIT_KEY, "entry", id.toLowerCase()] as const,
  url: ACTIVITY_ID_PATTERN.test(id) ? `/api/audit/activity/${id.toLowerCase()}` as const : null,
});


/** Filters both audit logs share: who (free text, debounced) and the range: a preset, or a custom from–to pair that wins when valid. */
export type AuditFilters = { user: string; range: (typeof AUDIT_RANGES)[number]; from: string; to: string; start: string; end: string };
const timeExpression: FilterParser<string> = raw => raw && isTimeExpression(raw) ? raw : "";
const AUDIT_FILTERS = { start: timeExpression, end: timeExpression, user: text(64), range: oneOf(AUDIT_RANGES, "7d"), from: isoDate, to: isoDate } satisfies { [K in keyof AuditFilters]: FilterParser<AuditFilters[K]> };
export const customRange = (f: { from: string; to: string }) => (f.from && f.to && rangeProblem(f.from, f.to) === null ? { from: f.from, to: f.to } : null);
/** API parameters: a valid custom from–to, else the preset as from/to calendar dates (app time zone, today included). */
const auditParams = ({ range, from, to, start, end, ...rest }: AuditFilters & Record<string, string>) =>
  ({ ...rest, ...(resolveTimeRange({ start, end }, Date.now()) ? { start, end } : customRange({ from, to }) ?? presetRange(range, Date.now())) });

export type ActivityFilters = AuditFilters & { action: string; actorId: string; targetType: string; targetId: string };
const exact: FilterParser<string> = raw => raw ?? "";
export const ACTIVITY: TableDef<ActivityFilters> = {
  facets: true,
  key: AUDIT_KEY[0], path: "/api/audit/activity", params: auditParams, transient: ["entry"], rawFilters: ["actorId", "targetType", "targetId"],
  spec: { sorts: ACTIVITY_SORTS, defaultSort: "-at", search: ["user"], filters: { ...AUDIT_FILTERS, action: multiChoice(), actorId: exact, targetType: exact, targetId: exact } },
};
export type AuthLogFilters = AuditFilters & { event: string; method: string };
export const AUTH_LOG: TableDef<AuthLogFilters> = {
  facets: true,
  key: AUDIT_KEY[0], path: "/api/audit/auth", params: auditParams,
  spec: {
    sorts: AUTH_LOG_SORTS, defaultSort: "-at", search: ["user"],
    filters: { ...AUDIT_FILTERS, event: multiChoice(), method: multiChoice() },
  },
};

// Open API connectors (DEC-053): the integrations module.
export const INTEGRATIONS_KEY = ["integrations"] as const;
export const CONNECTORS: TableDef<{ q: string }> = {
  key: INTEGRATIONS_KEY[0], path: "/api/integrations/connectors", spec: { sorts: CONNECTOR_SORTS, defaultSort: "name", search: ["q"], filters: { q: text(200) } },
};
/** The connectors as the call log's connector filter lists them: one page of 100, name A–Z. */
export const CONNECTOR_OPTIONS = { key: [...INTEGRATIONS_KEY, "connector-options"] as const, url: "/api/integrations/connectors?pageSize=100" as const };
/** One logged call, masked (the call log's dialog); its full call is a POST (reveal), never cached. */
export const connectorCall = (id: string) => ({ key: [...INTEGRATIONS_KEY, "call", id] as const, url: `/api/integrations/calls/${encodeURIComponent(id)}` as const });
export const connectorDetail = (id: string) => ({ key: [...INTEGRATIONS_KEY, "connector", id] as const, url: `/api/integrations/connectors/${encodeURIComponent(id)}` as const });
/** The connector call log's filters: the header's range (start–end or from–to), one connector, checks, search. */
export type CallFilters = { q: string; connector: string; environment: string; outcome: string; origin: string; start: string; end: string; from: string; to: string };
const uuidOnly: FilterParser<string> = raw => raw && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw) ? raw.toLowerCase() : "";
/**
 * The connector call log (Open API), newest first; `call` (the one open in the dialog) stays while paging. Without a
 * range in the URL it reads today (app time zone), as the header's date control says.
 */
export const CONNECTOR_CALLS: TableDef<CallFilters> = {
  facets: true, key: INTEGRATIONS_KEY[0], path: "/api/integrations/calls", transient: ["call"],
  spec: { sorts: CALL_SORTS, defaultSort: "-startedAt", search: ["q"], filters: { q: text(200), connector: uuidOnly, environment: multiChoice(), outcome: multiChoice(), origin: multiChoice(), start: timeExpression, end: timeExpression, from: isoDate, to: isoDate } },
  params: ({ start, end, from, to, ...rest }) => ({ ...rest, ...(resolveTimeRange({ start, end }, Date.now()) ? { start, end } : customRange({ from, to }) ?? { from: appDate(Date.now()), to: appDate(Date.now()) }) }),
};

/** Global inbox: keys shared by the shell prefetch and recipient-owned client reads. */
export const NOTIFICATIONS_KEY = ["notifications"] as const;
export const NOTIFICATION_SUMMARY = { key: [...NOTIFICATIONS_KEY, "summary"] as const, url: "/api/notifications/summary" };
export const NOTIFICATION_PREFERENCES = { key: [...NOTIFICATIONS_KEY, "preferences"] as const, url: "/api/notifications/preferences" };
export const notificationInbox = (state: "all" | "unread" | "archived", page: number) => {
  const url = `/api/notifications?${new URLSearchParams({ state, page: String(page), pageSize: "15", sort: "-createdAt" })}`;
  return { key: [...NOTIFICATIONS_KEY, url], url };
};

export const REPORTS_KEY = ["reports"] as const;
export const REPORT_FILE_STATES = ["queued", "running", "ready", "failed", "expired"] as const;
const templateSpec: TableSpec<{ q: string }> = { sorts: ["name", "createdAt"], defaultSort: "name", search: ["q"], filters: { q: text(200) } };
const fileSpec: TableSpec<{ q: string; state: string }> = { sorts: ["createdAt", "state"], defaultSort: "-createdAt", search: ["q"],
  filters: { q: text(200), state: oneOf(["", ...REPORT_FILE_STATES], "") } };
export const reportRoot = (space: string) => `/api/spaces/${encodeURIComponent(space)}/reports` as const;
export const reportTemplates = (space: string): TableDef<{ q: string }> => ({ key: REPORTS_KEY[0], path: `${reportRoot(space)}/templates`, spec: templateSpec });
export const reportFiles = (space: string): TableDef<{ q: string; state: string }> => ({ key: REPORTS_KEY[0], path: `${reportRoot(space)}/files`, spec: fileSpec });
const destinationSpec: TableSpec<{ q:string }> = { sorts:["name"], defaultSort:"name", search:["q"], filters:{q:text(200)} };
export const reportDestinations = (space:string): TableDef<{ q:string }> => ({ key:REPORTS_KEY[0],path:`${reportRoot(space)}/destinations`,spec:destinationSpec });
export const reportSends = (space:string,fileId:string): TableDef<NoFilters> => ({ key:REPORTS_KEY[0],path:`${reportRoot(space)}/sends`,
  spec:{sorts:["createdAt","state"],defaultSort:"-createdAt",filters:{}},params:() => ({fileId}) });
function reportRead(url: string) { return { key: [...REPORTS_KEY, url], path: url }; }
export const reportConfigurations = (space: string, page = 1, pageSize = 15) =>
  reportRead(`${reportRoot(space)}/configurations?page=${page}&pageSize=${pageSize}`);
export const reportDatasets = (space: string, page = 1) => reportRead(`${reportRoot(space)}/datasets?pageSize=100${page === 1 ? "" : `&page=${page}`}`);
export const reportTemplate = (space: string, id: string) => reportRead(`${reportRoot(space)}/templates/${encodeURIComponent(id)}`);
export const reportVersion = (space: string, id: string, version: string) => reportRead(`${reportTemplate(space, id).path}/versions/${encodeURIComponent(version)}`);
export const reportFile = (space: string, id: string) => reportRead(`${reportRoot(space)}/files/${encodeURIComponent(id)}`);

export const MAPPINGS_KEY = ["mappings"] as const;
export const mappingHref = (space: string) => `/spaces/${encodeURIComponent(space.toLowerCase())}/mappings` as const;
export const mappingRoot = (space: string) => `/api${mappingHref(space)}` as const;
const mappingListSpec: TableSpec<{ q:string }> = { sorts:["name","createdAt"],defaultSort:"name",search:["q"],filters:{q:text(200)} };
export const mappingsList = (space: string): TableDef<{ q:string }> => ({ key:MAPPINGS_KEY[0],path:mappingRoot(space),spec:mappingListSpec });
const executionListSpec: TableSpec<NoFilters> = { sorts:["createdAt","status"],defaultSort:"-createdAt",filters:{} };
export const mappingExecutions = (space:string,id:string): TableDef<NoFilters> => ({ key:MAPPINGS_KEY[0],path:`${mappingRoot(space)}/${encodeURIComponent(id)}/executions`,spec:executionListSpec });
export const mappingRead = (path: string) => ({ key:[...MAPPINGS_KEY,path],path });
export const bindingPath = (space:string) => `/api/spaces/${encodeURIComponent(space.toLowerCase())}/integration-bindings` as const;
const bindingSpec: TableSpec<{q:string}> = { ...mappingListSpec, sorts:["name"] };
export const adminBindings = (space:string): TableDef<{q:string}> => ({ key:INTEGRATIONS_KEY[0],path:`${bindingPath(space)}/admin`,spec:bindingSpec });

export function catalogRead(key:readonly string[],path:string,page=1) {
  const url=`${path}?pageSize=100&page=${page}`;
  return {key:[...key,"catalog",url],path:url};
}
export function memberSampleRead(space:string,q="",page=1) {
  const url=`/api/spaces/${encodeURIComponent(space)}/members?${new URLSearchParams({q,page:String(page),sort:"name",pageSize:"25"})}`;
  return mappingRead(url);
}

// AI-DLC (DEC-066): Home across the caller's spaces, a space's project, its runs, one run and its events, all the aidlc
// module's. A decision or a request invalidates AIDLC_KEY: every AI-DLC read refreshes, Home's tiles included.
export const AIDLC_KEY = ["aidlc"] as const;
const aidlcRoot = (space: string) => `/api/spaces/${encodeURIComponent(space)}/aidlc` as const;
/** Home v4 (PRD 0.83): `range` is the Runs card's window; today (the default) keeps the key the sidebar and the prefetch share. */
/** `part` (PRD 0.85) narrows one project to one part; without the project it is dropped (the API refuses it alone). */
export const aidlcHome = (projectId?: string, range: "today" | "7d" | "30d" = "today", part?: string | null) => {
  const p = projectId && part ? part : null;
  const q = new URLSearchParams({ ...(projectId ? { projectId } : {}), ...(range !== "today" ? { range } : {}), ...(p ? { part: p } : {}) }).toString();
  return { key: [...AIDLC_KEY, "home", projectId ?? "", ...(range !== "today" ? [range] : []), ...(p ? [`part:${p}`] : [])] as const, url: `/api/aidlc/home${q ? `?${q}` : ""}` };
};
/** Q8: the AI-DLC bar's search, runs, projects and people (the palette; text already trimmed and cut). */
/** Whether the worker runs: asked again by the line on top of every page. */
export const aidlcWorker = () => ({ key: [...AIDLC_KEY, "worker"] as const, url: "/api/aidlc/worker" });
export const aidlcSearch = (q: string) => ({ key: [...AIDLC_KEY, "search", q] as const, url: `/api/aidlc/search?q=${encodeURIComponent(q)}` });
export const aidlcProject = (space: string) => ({ key: [...AIDLC_KEY, "project", space] as const, url: `${aidlcRoot(space)}/project` });
/** A project's parts (PRD 0.85), and the part read from a request's words for New request's check step (a POST, read only). */
/** A run's attached files (F-A7), at most 5, for its Files tab. */
export const aidlcRunAttachments = (space: string, id: string) => ({ key: [...AIDLC_KEY, "attachments", space, id] as const, url: `${aidlcRoot(space)}/runs/${encodeURIComponent(id)}/attachments` });
/** Where a project's product plan stands with its list of requests (PRD 19.2), and the documents of one plan as text. */
export const aidlcProduct = (space: string) => ({ key: [...AIDLC_KEY, "product", space] as const, url: `${aidlcRoot(space)}/product` });
export const aidlcRunProduct = (space: string, id: string) => ({ key: [...AIDLC_KEY, "run-product", space, id] as const, url: `${aidlcRoot(space)}/runs/${encodeURIComponent(id)}/product` });
export const aidlcParts = (space: string) => ({ key: [...AIDLC_KEY, "parts", space] as const, url: `${aidlcRoot(space)}/parts` });
export const aidlcDeployKeys = (space: string) => ({ key: [...AIDLC_KEY, "deploy-keys", space] as const, url: `${aidlcRoot(space)}/project/deploy-keys` });
export const aidlcPartMatch = (space: string, text: string, part: string | null = null) => ({ key: [...AIDLC_KEY, "parts", space, "match", text, part] as const, url: `${aidlcRoot(space)}/parts/match` });
export const AIDLC_RUN_SORTS = ["number", "updatedAt"] as const;
export const AIDLC_RUNS = (space: string): TableDef<{ stage: string; q: string }> => ({
  key: AIDLC_KEY[0], path: `${aidlcRoot(space)}/runs`,
  spec: { sorts: AIDLC_RUN_SORTS, defaultSort: "-updatedAt", search: ["q"], filters: { stage: oneOf(["", ...STAGES], ""), q: text(200) } },
  // The project page's tab and Table or Board choice ride in the same URL; the table keeps them when it changes.
  transient: ["tab", "view"],
});
/**
 * The Requests page (PRD 12.4): tab Mine or All and the statuses in the URL; the top bar's project rides as a parameter.
 * It lists the requests that change an app; `kind=all` (the sidebar's Now links, whose counts hold them) adds the plans.
 */
export type AidlcRequestFilters = { tab: string; status: string; q: string; kind: string };
export const AIDLC_REQUEST_SPEC = { sorts: AIDLC_RUN_SORTS, defaultSort: "-updatedAt", search: ["q"], filters: { tab: oneOf(["mine", "all"], "mine"), status: multiChoice(), q: text(200), kind: oneOf(["change", "all"], "change") } } as const;
export const AIDLC_REQUESTS = (projectId: string | null): TableDef<AidlcRequestFilters> => ({
  key: AIDLC_KEY[0], path: "/api/aidlc/requests", spec: AIDLC_REQUEST_SPEC,
  params: (f) => ({ ...f, kind: f.kind === "all" ? "" : f.kind, ...(projectId ? { projectId } : {}) }),
});
/** The Planning page (PRD 1.53): the product plans the caller may read, everyone's; the picked project rides as a parameter. */
export type AidlcPlanFilters = { status: string; q: string };
const AIDLC_PLAN_SPEC = { sorts: AIDLC_RUN_SORTS, defaultSort: "-updatedAt", search: ["q"], filters: { status: multiChoice(), q: text(200) } } as const;
export const AIDLC_PLANS = (projectId: string | null): TableDef<AidlcPlanFilters> => ({
  key: AIDLC_KEY[0], path: "/api/aidlc/requests", spec: AIDLC_PLAN_SPEC,
  params: (f) => ({ ...f, tab: "all", kind: "plan", ...(projectId ? { projectId } : {}) }),
});
/** The Security menu (PRD 19.9): the checks the caller may read, newest first; the picked project rides as a parameter. */
export type AidlcCheckFilters = { state: string; q: string };
export const AIDLC_CHECKS = (projectId: string | null): TableDef<AidlcCheckFilters> => ({
  key: AIDLC_KEY[0], path: "/api/aidlc/security-checks",
  spec: { sorts: ["createdAt"], defaultSort: "-createdAt", search: ["q"], filters: { state: multiChoice(), q: text(200) } },
  ...(projectId ? { params: (f: AidlcCheckFilters) => ({ ...f, projectId }) } : {}),
});
export const aidlcCheck = (id: string) => ({ key: [...AIDLC_KEY, "check", id] as const, url: `/api/aidlc/security-checks/${encodeURIComponent(id)}` });
export const aidlcCheckActivity = (id: string) => [...AIDLC_KEY, "check-activity", id] as const;
/** What came after `after`, in order, 100 a page. */
export const aidlcCheckActivityUrl = (id: string, after: number) => `/api/aidlc/security-checks/${encodeURIComponent(id)}/activity?${new URLSearchParams({ pageSize: "100", sort: "seq", after: String(after) })}`;
/**
 * A project's Requests tab (PRD 0.37): the Requests read narrowed to the project, every request (no Mine or All: the
 * project page's own `tab` names Requests, Members or Settings), with the same status filter.
 */
export type AidlcProjectRequestFilters = { status: string; q: string };
export const AIDLC_PROJECT_REQUESTS = (projectId: string): TableDef<AidlcProjectRequestFilters> => ({
  key: AIDLC_KEY[0], path: "/api/aidlc/requests",
  spec: { sorts: AIDLC_RUN_SORTS, defaultSort: "-updatedAt", search: ["q"], filters: { status: multiChoice(), q: text(200) } },
  params: (f) => ({ ...f, tab: "all", projectId }),
  transient: ["tab", "view"],
});
/** The Decisions page (PRD 12.4): the tab and the kinds in the URL; one fixed order (`due`). */
export type AidlcDecisionFilters = { tab: string; kind: string; q: string };
const AIDLC_DECISION_SPEC = { sorts: ["due"], defaultSort: "due", search: ["q"], filters: { tab: oneOf(["waitingForMe", "decidedByMe", "waitingForOthers"], "waitingForMe"), kind: multiChoice(), q: text(200) } } as const;
export const AIDLC_DECISIONS = (projectId: string | null): TableDef<AidlcDecisionFilters> => ({
  key: AIDLC_KEY[0], path: "/api/aidlc/decisions", spec: AIDLC_DECISION_SPEC, ...(projectId ? { params: (f: AidlcDecisionFilters) => ({ ...f, projectId }) } : {}),
});
/** Where a project lives (its space), for the project page whose address carries only the project's id (PRD 12.4). */
export const aidlcProjectPlace = (id: string) => ({ key: [...AIDLC_KEY, "projectPlace", id] as const, url: `/api/aidlc/projects/${encodeURIComponent(id)}` });
/** The AI-DLC project's Members tab: the space's members table, keeping the page's tab in the URL. */
export const AIDLC_MEMBERS = (space: string): TableDef<{ q: string }> => ({ ...SPACE_MEMBERS(space), transient: ["tab"] });
/**
 * A project's Members with their two permissions (PRD 1.18), one page of 100 by name, `q` as the Members tab's search.
 * Honest limit: a project with more than 100 Members shows the permissions of the first 100 found.
 */
export const aidlcMemberPermissions = (space: string, q = "") => ({
  key: [...AIDLC_KEY, "memberPermissions", space, q] as const,
  url: `${aidlcRoot(space)}/member-permissions?${new URLSearchParams({ pageSize: "100", sort: "name", ...(q ? { q } : {}) })}`,
});
/** The project's away periods not over yet (PRD 4.4), soonest first, 15 a page. */
export const aidlcAway = (space: string, page = 1) => ({
  key: [...AIDLC_KEY, "away", space, page] as const,
  url: `${aidlcRoot(space)}/away?${new URLSearchParams({ page: String(page), pageSize: "15", sort: "start" })}`,
});
/** One column of the project's board: the runs in its stages, newest change first, one page of 15 (never unbounded). */
export const aidlcBoardColumn = (projectId: string, stages: readonly string[], page = 1) => ({
  key: [...AIDLC_KEY, "board", projectId, stages.join(","), page] as const,
  url: `/api/aidlc/requests?${new URLSearchParams([["page", String(page)], ["pageSize", "15"], ["sort", "-updatedAt"], ["tab", "all"], ["projectId", projectId], ...stages.map((s) => ["stage", s])])}`,
});
/** The project's "Working side by side" card (Q53): its requests not finished yet, oldest first, one page; null: of every project (the 3D office). */
export const aidlcOpenRequests = (projectId: string | null) => ({
  key: [...AIDLC_KEY, "open", projectId ?? ""] as const,
  url: `/api/aidlc/requests?${new URLSearchParams([["pageSize", "100"], ["sort", "number"], ["tab", "all"], ...(projectId ? [["projectId", projectId]] : []), ...["running", "waiting", "parked"].map((s) => ["status", s])])}`,
});
/** Who works now, for the 3D office: every running request the caller may see, newest first, one page. */
export const aidlcWorkingNow = () => ({
  key: [...AIDLC_KEY, "workingNow"] as const,
  url: `/api/aidlc/requests?${new URLSearchParams([["page", "1"], ["pageSize", "25"], ["sort", "-updatedAt"], ["tab", "all"], ["status", "running"]])}`,
});
/** Where a run lives (its space), for the run page whose address carries only the run's id (PRD 12.4). */
/** Q21: the decisions waiting for the viewer, soonest due first (the first page), for the run page's "Next decision". */
export const aidlcWaitingForMe = () => ({
  key: [...AIDLC_KEY, "waitingForMe"] as const,
  url: `/api/aidlc/decisions?${new URLSearchParams({ tab: "waitingForMe", sort: "due", page: "1", pageSize: "15" })}`,
});
/** The Insights tabs' API parameters from their URL state. */
const insightsParams = (st: InsightsState): Record<string, string> =>
  ({ ...(st.projectId ? { projectId: st.projectId } : {}), range: st.range });
/** Insights / Results (Q9): the API read for one page state (`insightsState`). */
export const aidlcAdminResults = (st: InsightsState) => ({
  key: [...AIDLC_KEY, "admin", "results", st.projectId ?? "", st.range] as const, url: `/api/aidlc/admin/results?${new URLSearchParams(insightsParams(st))}`,
});
/** Results' combined network (F-B5, FR-UI-25): the same runs as Results, read once the card comes into view. */
export const aidlcAdminNetwork = (st: InsightsState) => ({
  key: [...AIDLC_KEY, "admin", "network", st.projectId ?? "", st.range] as const, url: `/api/aidlc/admin/results/network?${new URLSearchParams(insightsParams(st))}`,
});
/** The runs one line of the combined network counts (`line` in the URL), newest first. */
export const ADMIN_NETWORK_RUNS = (st: InsightsState, line: string): TableDef<NoFilters> => ({
  key: AIDLC_KEY[0], path: "/api/aidlc/admin/results/network/runs", transient: ["project", "range", "line"],
  spec: { sorts: ["createdAt"], defaultSort: "-createdAt", filters: {} }, params: () => ({ ...insightsParams(st), line }),
});
export const aidlcAdminSpending = (st: InsightsState) => ({
  key: [...AIDLC_KEY, "admin", "spending", st.projectId ?? "", st.range] as const, url: `/api/aidlc/admin/spending?${new URLSearchParams(insightsParams(st))}`,
});
/** Insights / Spending's "Cost per request" (Q10): search and what happened in the table's URL state, the tab's choices around it. */
export type AdminSpendFilters = { q: string; outcome: string };
export const ADMIN_SPEND_SPEC = { sorts: ["number", "updatedAt"], defaultSort: "-updatedAt", search: ["q"], filters: { q: text(200), outcome: multiChoice() } } as const;
export const ADMIN_SPEND_REQUESTS = (st: InsightsState): TableDef<AdminSpendFilters> => ({
  key: AIDLC_KEY[0], path: "/api/aidlc/admin/spending/requests", spec: ADMIN_SPEND_SPEC, params: (f) => ({ ...f, ...insightsParams(st) }),
});
/** Audit / Run decisions (Q11): the cards, the weeks of the chart (`weeks` in the URL) and who decided most. */
export const aidlcAdminDecisions = (weeks: DecisionWeeks) => ({
  key: [...AIDLC_KEY, "admin", "decisions", weeks] as const, url: `/api/aidlc/admin/decisions/summary?${new URLSearchParams({ weeks })}`,
});
/** The page's weeks from the URL's `weeks`: "5w" unless it names another. */
export const decisionWeeks = (w: string | null): DecisionWeeks => ((DECISION_WEEKS as readonly string[]).includes(w ?? "") ? (w as DecisionWeeks) : "5w");
/** "All decisions" (Q11): search and the filters in the table's URL state; the API names them the same. */
export type AdminDecisionFilters = { q: string; kind: string; outcome: string; personId: string };
export const ADMIN_DECISIONS: TableDef<AdminDecisionFilters> = {
  key: AIDLC_KEY[0], path: "/api/aidlc/admin/decisions", transient: ["decision", "weeks"],
  spec: { sorts: ["decidedAt"], defaultSort: "-decidedAt", search: ["q"], filters: { q: text(200), kind: multiChoice(), outcome: multiChoice(), personId: multiChoice() } },
};
/** People and access / Users (F-B3): search, Admin or not, status and project in the table's URL state; the API names them the same. */
export type AdminPeopleFilters = { q: string; admin: string; status: string; projectId: string };
export const ADMIN_PEOPLE: TableDef<AdminPeopleFilters> = {
  key: AIDLC_KEY[0], path: "/api/aidlc/admin/people",
  spec: { sorts: ["name", "email", "lastLoginAt"], defaultSort: "name", search: ["q"], filters: { q: text(200), admin: multiChoice(), status: multiChoice(), projectId: multiChoice() } },
};
/** Settings (Q12): the organisation's ground rules and its AI helpers. */
export const aidlcAdminPolicy = () => ({ key: [...AIDLC_KEY, "admin", "policy"] as const, url: "/api/aidlc/admin/policy" });
export const aidlcAdminAgents = () => ({ key: [...AIDLC_KEY, "admin", "agents"] as const, url: "/api/aidlc/admin/agents" });
/** One person as the People list shows them: Edit user and the user's page in the product. */
export const aidlcAdminPerson = (userId: string) => ({ key: [...AIDLC_KEY, "admin", "person", userId] as const, url: `/api/aidlc/admin/people/${encodeURIComponent(userId)}` });
/** Settings / Kill switch history (Q12): every turn of the organisation's switch, newest first, searched in `q`. */
export const ADMIN_KILL_HISTORY: TableDef<{ q: string }> = {
  key: AIDLC_KEY[0], path: "/api/aidlc/admin/kill-history", spec: { sorts: ["at"], defaultSort: "-at", search: ["q"], filters: { q: text(200) } },
};
/** One decision, for the side panel. */
export const aidlcAdminDecision = (id: string) => ({ key: [...AIDLC_KEY, "admin", "decision", id] as const, url: `/api/aidlc/admin/decisions/${encodeURIComponent(id)}` });
export const aidlcRunPlace = (id: string) => ({ key: [...AIDLC_KEY, "place", id] as const, url: `/api/aidlc/runs/${encodeURIComponent(id)}` });
export const aidlcRun = (space: string, id: string) => ({ key: [...AIDLC_KEY, "run", space, id] as const, url: `${aidlcRoot(space)}/runs/${encodeURIComponent(id)}` });
/** The run's newest design in Figma (rancangan-figma.md): none, waiting, drawn, not needed or failed. */
export const aidlcRunDesign = (space: string, id: string) => ({ key: [...AIDLC_KEY, "design", space, id] as const, url: `${aidlcRoot(space)}/runs/${encodeURIComponent(id)}/design` });
/** A run's live activity (the Terminal): the run's key, the prefix of one key per watched agent (`aidlcActivityOf`). */
export const aidlcActivityKey = (space: string, id: string) => [...AIDLC_KEY, "activity", space, id] as const;
export const aidlcActivityOf = (space: string, id: string, actor: string) => [...aidlcActivityKey(space, id), actor] as const;
/** One agent's blocks: past `after` in seq order, or the newest first (`newest`). */
export const aidlcActivityUrl = (space: string, id: string, actor: string, ask: { after?: number; page: number; newest: boolean }) =>
  `${aidlcRoot(space)}/runs/${encodeURIComponent(id)}/activity?${new URLSearchParams({ actor, page: String(ask.page), pageSize: "100", sort: ask.newest ? "-seq" : "seq", ...(ask.after === undefined ? {} : { after: String(ask.after) }) })}`;
/** A run's events in log order, 100 a page (the API's largest page). */
export const aidlcEvents = (space: string, id: string, page = 1) => ({
  key: [...AIDLC_KEY, "events", space, id, page] as const,
  url: `${aidlcRoot(space)}/runs/${encodeURIComponent(id)}/events?${new URLSearchParams({ page: String(page), pageSize: "100", sort: "seq" })}`,
});
