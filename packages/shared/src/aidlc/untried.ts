/**
 * An app nobody has built or tried, because a tool, a package or a part of the Android SDK is not on this computer. The engine alone
 * says so, from its own checks (`toolchain.ts`), never an agent. Such a round is no failure and no success: every page has to say it.
 */
export type UntriedKind = "flutter" | "kotlin";
/** `missing`: names only ("Flutter", "Android SDK Platform 37", "package bloc"), so a page shows them in any language. */
export interface Untried { kind: UntriedKind; missing: string[] }
export const UNTRIED_KIND: Readonly<Record<UntriedKind, string>> = { flutter: "Flutter", kotlin: "Kotlin" };
const MOST = 10, LONGEST = 120;
/** As it is kept and shown: one plain line each, at most ten. */
export const untriedOf = (u: Untried): Untried => ({ kind: u.kind, missing: u.missing.slice(0, MOST).map((m) => m.replace(/[\s\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]+/g, " ").trim().slice(0, LONGEST)).filter(Boolean) });
/** A logged value as the parser accepts it, else null. */
export function validUntried(x: unknown): Untried | null {
  const u = x as Partial<Untried> | null;
  if (!u || typeof u !== "object" || !Object.hasOwn(UNTRIED_KIND, String(u.kind)) || !Array.isArray(u.missing) || !u.missing.length || u.missing.length > MOST) return null;
  return u.missing.every((m) => typeof m === "string" && m.trim() !== "" && m.length <= LONGEST) ? { kind: u.kind!, missing: [...u.missing] } : null;
}
export const missingText = (u: Untried): string => u.missing.join(", ");
/** The two ways the automatic checks end without a failure. Only the first says that everything ran. */
export const CI_GREEN = "CI green", CI_UNTRIED = "CI green, app not tried";
/** Nothing failed, so the work went on to QA. Whether the app was tried is `CI_UNTRIED`'s to say. */
export const ciPassed = (title: string): boolean => title === CI_GREEN || title === CI_UNTRIED;
