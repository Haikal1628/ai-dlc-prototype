import type { ActivityDto } from "@starterkit/shared/contracts/audit";
import { ENGLISH, type Say, type ScreenKey } from "@/lib/shared/screen-words";

const TYPES = ["user", "role", "permission", "project", "profile", "workflow", "connector", "space", "approval"];
/** Event identity only: no lookup or assumption that the target still exists. A recorded type this build doesn't name shows as recorded. */
export function activitySummary(entry: Pick<ActivityDto, "actor" | "target">, say: Say = ENGLISH): string {
  const actor = entry.actor.name || entry.actor.id || say("audit.unknownUser");
  const target = entry.target.label || entry.target.id || say("audit.unknownTarget");
  const type = TYPES.includes(entry.target.type) ? say(`audit.type.${entry.target.type}` as ScreenKey) : entry.target.type;
  return say("audit.by", { actor, rest: `${type ? `${type}: ` : ""}${target}` });
}
