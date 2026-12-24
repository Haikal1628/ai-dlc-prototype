import { formatDateTimeLong, monthsIn } from "@starterkit/ui/lib/format";
import { ACTION_LABEL, MASK, SECRET_KEY } from "./audit";

export type ActivityChangeRow = { key: string; label: string } & ({ kind: "change"; before: string; after: string; /** The earlier snapshot didn't hold the field. */ fresh?: true } | { kind: "value"; value: string });
export type ActivityChanges = { heading: string; rows: ActivityChangeRow[]; message?: string };
/**
 * The words of the change presentation, English as the source; a screen in another language passes its own
 * (`ChangeWords`), and the API's CSV keeps these. `field.*`: the recorded fields' names; `{n}`, `{label}` holes.
 */
export const CHANGE_WORDS = {
  "field.name": "Name", "field.username": "Username", "field.email": "Email", "field.isActive": "Status", "field.isLdap": "Directory sign-in",
  "field.roles": "Roles", "field.permissions": "Permissions", "field.invited": "Invitation requested", "field.connected": "Connected accounts",
  "field.twoFactorEnabled": "Two-factor authentication", "field.description": "Description", "field.createdAt": "Created", "field.updatedAt": "Updated",
  "field.session": "Session", "field.provider": "Provider",
  "field.version": "Version", "field.versionId": "Version ID", "field.workflowName": "Workflow name", "field.spec": "Definition", "field.status": "State",
  "field.maker": "Draft author", "field.people": "Referenced people", "field.submittedBy": "Submitted by", "field.submittedAt": "Submitted",
  "field.decidedBy": "Decided by", "field.decidedAt": "Decided", "field.reviewComment": "Review comment", "field.overrideReason": "Override reason",
  // the readable comparison's own names (audit-readable.ts)
  "field.id": "ID", "field.levels": "Approval levels", "field.groups": "Approval groups", "field.need": "Approval requirement", "field.kind": "Rule", "field.n": "Required approvals",
  "item.levels": "Level", "item.groups": "Group",
  notRecorded: "Not recorded", notSet: "Not set", emptyText: "Empty text", notNamed: "Not named", active: "Active", inactive: "Inactive", yes: "Yes", no: "No",
  none: "None", noFields: "No fields", anyApprover: "Any one approver", everyApprover: "Every approver", atLeast: "At least {n} approvers",
  "status.in_review": "In review", "status.draft": "Draft", "status.published": "Published", "status.retired": "Retired", "status.pending": "Waiting",
  "status.approved": "Approved", "status.rejected": "Rejected",
  initialValues: "Initial values", beforeDiscard: "Values before discard", beforeDeletion: "Values before deletion", changes: "Changes",
  notRecordedEvent: "Field values were not recorded for this event.", recordedValues: "Recorded values", permissionsBeforeDeletion: "Permissions before deletion",
  added: "{label} added", removed: "{label} removed", permissionsAdded: "Permissions added", permissionsRemoved: "Permissions removed",
  noShownChanges: "No field changes are shown for the recorded values.", noVisibleChanges: "No visible field changes were recorded.",
  detailsUpdated: "Record details updated", noFieldChanges: "No field changes recorded", more: "+{n} more",
} as const;
export type ChangeKey = keyof typeof CHANGE_WORDS;
/** One language's change words (`lang` writes the months of a recorded time); English by default. */
export type ChangeWords = { lang?: string; words: Record<ChangeKey, string> };
export const CHANGE_EN: ChangeWords = { words: CHANGE_WORDS };
export const changeText = (w: ChangeWords, key: ChangeKey, vars: Record<string, string | number> = {}) => w.words[key].replace(/\{(\w+)\}/g, (hole, v: string) => String(vars[v] ?? hole));

/** The fields this presentation names; any other keeps its recorded key. */
const LABELLED = new Set(["name", "username", "email", "isActive", "isLdap", "roles", "permissions", "invited", "connected", "twoFactorEnabled", "description",
  "createdAt", "updatedAt", "session", "provider", "version", "versionId", "workflowName", "spec", "status", "maker", "people", "submittedBy", "submittedAt",
  "decidedBy", "decidedAt", "reviewComment", "overrideReason"]);
const has = (v: object, key: string) => Object.hasOwn(v, key);
const label = (key: string, w: ChangeWords) => LABELLED.has(key) ? w.words[`field.${key}` as ChangeKey] : key;
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === "string" && x.trim().length > 0);
const ordered = (v: string[]) => [...new Set(v)].sort();
/** Compare only evidence we can display: a changed raw secret is not proof of changed masked content. */
const safeJson = (v: unknown) => JSON.stringify(v, (key, value: unknown) => key && SECRET_KEY.test(key) && value != null ? MASK : value);
const comparable = (key: string, v: unknown) => SECRET_KEY.test(key) && v != null ? MASK : safeJson(v);
function dateValue(v: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T/.exec(v);
  if (!match) return null;
  const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const ms = Date.parse(v);
  return day.toISOString().slice(0, 10) === v.slice(0, 10) && Number.isFinite(ms) ? ms : null;
}
function show(key: string, v: unknown, w: ChangeWords, present = true, stringSet = false): string {
  if (!present || v === undefined) return w.words.notRecorded;
  if (v === null) return w.words.notSet;
  if (SECRET_KEY.test(key)) return MASK;
  if (v === "") return w.words.emptyText;
  if (typeof v === "boolean") return key === "isActive" ? (v ? w.words.active : w.words.inactive) : (v ? w.words.yes : w.words.no);
  if (typeof v === "string") {
    const ms = key === "createdAt" || key === "updatedAt" ? dateValue(v) : null;
    return ms === null ? v : monthsIn(w.lang, formatDateTimeLong(ms));
  }
  if (typeof v === "number") return String(v);
  if (Array.isArray(v) && v.length === 0) return w.words.none;
  if (stringSet && strings(v) && v.every(x => !/[,\r\n]/.test(x) && x === x.trim())) return v.join(", ");
  if (key === "spec" && object(v)) return JSON.stringify(JSON.parse(safeJson(v)!), null, 2);
  return safeJson(v) ?? w.words.notRecorded;
}
const value = (key: string, title: string, text: string): ActivityChangeRow => ({ key, label: title, kind: "value", value: text });

/** Action-aware presentation only. Stored snapshots and the API DTO are never changed. Unknown shapes stay visible. */
export function presentActivityChanges(action: string, before: unknown, after: unknown, w: ChangeWords = CHANGE_EN): ActivityChanges {
  const known = has(ACTION_LABEL, action);
  const create = known && action.endsWith(".create") && object(after) && before == null;
  const discard = known && action.endsWith(".discard") && object(before) && after == null;
  const remove = known && (action.endsWith(".delete") || discard) && object(before) && after == null;
  const heading = w.words[create ? "initialValues" : discard ? "beforeDiscard" : remove ? "beforeDeletion" : "changes"];
  const rows: ActivityChangeRow[] = [];
  if (before == null && after == null) return { heading, rows, message: w.words.notRecordedEvent };
  // Scalar/array legacy snapshots are recorded values too, never silently converted to an empty object.
  if ((before != null && !object(before)) || (after != null && !object(after))) {
    if (safeJson(before) !== safeJson(after)) rows.push({ key: "snapshot", label: w.words.recordedValues, kind: "change", before: show("", before, w, before != null), after: show("", after, w, after != null) });
  } else {
    const b = object(before) ? before : {}, a = object(after) ? after : {};
    const roleDelta = (action === "role.create" || action === "role.update") && has(a, "added") && has(a, "removed") && strings(a.added) && strings(a.removed) && !a.added.some(x => (a.removed as string[]).includes(x));
    const createdPermissions = action === "permission.create" && has(a, "created") && strings(a.created);
    const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
    for (const key of keys) {
      if ((roleDelta && (key === "added" || key === "removed")) || (createdPermissions && key === "created")) continue;
      if (create || remove) {
        const side = create ? a : b;
        if (has(side, key)) rows.push(value(key, remove && action === "role.delete" && key === "permissions" ? w.words.permissionsBeforeDeletion : label(key, w), show(key, side[key], w, true, known && (key === "roles" || key === "permissions"))));
      } else if (known && (key === "roles" || key === "permissions") && has(b, key) && has(a, key) && strings(b[key]) && strings(a[key])) {
        const oldSet = ordered(b[key]), newSet = ordered(a[key]);
        const added = newSet.filter(x => !oldSet.includes(x)), removed = oldSet.filter(x => !newSet.includes(x));
        if (added.length) rows.push(value(`${key}:added`, changeText(w, "added", { label: label(key, w) }), show("", added, w, true, true)));
        if (removed.length) rows.push(value(`${key}:removed`, changeText(w, "removed", { label: label(key, w) }), show("", removed, w, true, true)));
      } else if (has(b, key) !== has(a, key) || comparable(key, b[key]) !== comparable(key, a[key])) {
        rows.push({ key, label: label(key, w), kind: "change", before: show(key, b[key], w, has(b, key), known && (key === "roles" || key === "permissions")), after: show(key, a[key], w, has(a, key), known && (key === "roles" || key === "permissions")) });
      }
    }
    if (roleDelta) {
      rows.push(value("permissions:added", w.words.permissionsAdded, show("", ordered(a.added as string[]), w, true, true)));
      rows.push(value("permissions:removed", w.words.permissionsRemoved, show("", ordered(a.removed as string[]), w, true, true)));
    }
    if (createdPermissions) rows.push(value("permissions:added", w.words.permissionsAdded, show("", ordered(a.created as string[]), w, true, true)));
  }
  return rows.length ? { heading, rows } : { heading, rows, message: w.words.noShownChanges };
}

/** Same facts and redaction as the detail UI; the existing CSV encoder still applies cell/formula safety. */
export function activityChangeText(action: string, before: unknown, after: unknown): string {
  const result = presentActivityChanges(action, before, after);
  return result.rows.map(row => row.kind === "change" ? `${row.label}: ${row.before} → ${row.after}` : `${row.label}: ${row.value}`).join("; ") || result.message || "";
}
