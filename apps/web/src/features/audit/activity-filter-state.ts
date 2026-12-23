import type { FilterField } from "@starterkit/ui/ds";
import type { ActivityFilters } from "@/lib/shared/queries";
import { englishOf, type Say } from "@/lib/shared/words/fill";
import { AUDIT_WORDS } from "@/lib/shared/words/audit-words";

const ENGLISH: Say<keyof typeof AUDIT_WORDS> = englishOf(AUDIT_WORDS);

const identity = (value: string) => value !== value.trim() || /[\u0000-\u001f\u007f]/.test(value) || value.includes(" · ") ? JSON.stringify(value) : value;
export function exactFilterSummary(search: Pick<URLSearchParams, "has" | "get">): Record<string, string> {
  return {
    exactActor: search.has("actorId") ? JSON.stringify([search.get("actorId")]) : "",
    exactTarget: search.has("targetType") || search.has("targetId") ? JSON.stringify([search.get("targetType"), search.get("targetId")]) : "",
  };
}
export const exactFilterFields = (say: Say<keyof typeof AUDIT_WORDS> = ENGLISH): readonly FilterField[] => [
  { key: "exactActor", label: say("audit.actorId"), format: value => { const [id] = JSON.parse(value) as [string]; return id === "" ? say("audit.emptyValue") : identity(id); } },
  { key: "exactTarget", label: say("audit.target"), format: value => {
    const [type, id] = JSON.parse(value) as [string | null, string | null];
    return `${type === null ? say("audit.missingType") : type === "" ? say("audit.emptyType") : identity(type)} · ${id === null ? say("audit.missingId") : id === "" ? say("audit.emptyId") : identity(id)}`;
  } },
];
/** These virtual fields are chip-only: only a deliberate clear produces real URL keys. Context actions set identities directly. */
export function exactFilterClearPatch(next: Record<string, string>, previous: Record<string, string>): Partial<ActivityFilters> {
  return {
    ...(next.exactActor === "" && previous.exactActor !== "" ? { actorId: "" } : {}),
    ...(next.exactTarget === "" && previous.exactTarget !== "" ? { targetType: "", targetId: "" } : {}),
  };
}
