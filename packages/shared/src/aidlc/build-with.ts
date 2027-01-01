import type { StructureKind } from "./structure";

/**
 * What a new app is built with, as the person who sends the first request may choose (Haikal, 31 Dec 2026): a website is Next.js, an app
 * for phones is React Native, Flutter or Kotlin. Each is the kind of project the engine's standard lays out (`STRUCTURE_KINDS`).
 */
export const BUILD_WITH = ["web", "mobile", "flutter", "kotlin"] as const satisfies readonly StructureKind[];
export type BuildWith = (typeof BUILD_WITH)[number];
/** Their names, the same in every language. */
export const BUILD_NAMES: Readonly<Record<BuildWith, string>> = { web: "Next.js", mobile: "React Native", flutter: "Flutter", kotlin: "Kotlin" };
export const isBuildWith = (x: unknown): x is BuildWith => BUILD_WITH.some((k) => k === x);
