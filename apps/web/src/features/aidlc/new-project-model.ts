import { LOCATION_LABEL, projectSlug, readLocation, type Location } from "@starterkit/shared/aidlc/new-project";
import { ApiError } from "@/lib/client/api";

/** Where the project's folder will be made (named beside a GitHub address); null until there is a name and a root. */
export function whereMade(root: string | null, name: string): string | null {
  return root && name.trim() ? `${root}/${projectSlug(name)}` : null;
}

/** What the one location field holds, read as it is typed: a folder or a GitHub address, or what is wrong with it. */
export function locationShown(text: string): { kind: Location["kind"]; label: string } | { problem: string } | null {
  if (!text.trim()) return null;
  const r = readLocation(text);
  return "problem" in r ? { problem: r.problem } : { kind: r.kind, label: LOCATION_LABEL[r.kind] };
}

/** The field an API refusal is about: a taken name (409) under the name, a location problem (400) under the location. */
export function failedField(e: unknown): "name" | "location" | "form" {
  if (!(e instanceof ApiError)) return "form";
  return e.code === "duplicate" ? "name" : e.code === "bad_request" ? "location" : "form";
}
