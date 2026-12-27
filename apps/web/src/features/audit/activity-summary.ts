import type { ActivityDto } from "@starterkit/shared/contracts/audit";
import { englishOf, type Say } from "@/lib/shared/words/fill";
import { AUDIT_ENTRY_WORDS } from "@/lib/shared/words/audit-entry-words";

type AuditKey = keyof typeof AUDIT_ENTRY_WORDS;
const ENGLISH: Say<AuditKey> = englishOf(AUDIT_ENTRY_WORDS);

const TYPES = ["user", "role", "permission", "project", "profile", "workflow", "connector", "space", "approval"];
/** Event identity only: no lookup or assumption that the target still exists. A recorded type this build doesn't name shows as recorded. */
export function activitySummary(entry: Pick<ActivityDto, "actor" | "target">, say: Say<AuditKey> = ENGLISH): string {
  const actor = entry.actor.name || entry.actor.id || say("audit.unknownUser");
  const target = entry.target.label || entry.target.id || say("audit.unknownTarget");
  const type = TYPES.includes(entry.target.type) ? say(`audit.type.${entry.target.type}` as AuditKey) : entry.target.type;
  return say("audit.by", { actor, rest: `${type ? `${type}: ` : ""}${target}` });
}
