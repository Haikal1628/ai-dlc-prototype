import path from "node:path";
import { PHONE_KINDS, standardAsked, type PhoneKind } from "@starterkit/shared/aidlc/structure";
import type { CiCommand } from "./ci";
import type { AppKind } from "./toolchain";
import { readPreview } from "./deploy";
import { gitRun, names } from "./git";
import { scrubbedEnv, sh } from "./proc";

/**
 * An app for phones, made with Expo (PRD 19.5): its checks, its preview and QA use its web version at phone size, which asks for no
 * Android tools. A file to install on a phone (APK) is not made yet (A-3), and a run says so when it is planned, not at its end.
 */
export const PHONE_COMMAND = "phone app check";

const WEBSITE = ["next", "nuxt", "astro", "vite", "gatsby", "@angular/core", "@remix-run/react", "@sveltejs/kit", "react-scripts"];
/** Tools that make an app for phones out of web or JavaScript code: the Android folder they keep is theirs, and no Kotlin project. */
const OTHER_NATIVE = ["react-native", "expo", "@capacitor/core", "@capacitor/android", "cordova", "cordova-android", "@nativescript/core"];
/**
 * What kind of app for phones the project is at this version, or null: Flutter by a pubspec.yaml that asks for its SDK, with an app to
 * start (`lib/main.dart`, or one for each flavor); Expo by its packages; Kotlin by a Gradle build of an Android app, with Kotlin
 * code. The project's own folder decides, and only when that has none do its other ones; beside a website it is none. Flutter and Expo both keep a Gradle build, so Kotlin comes last.
 */
export async function phoneKind(repo: string, rev: string): Promise<PhoneKind | null> {
  const files = (await names(repo, "ls-tree", "-r", "--name-only", rev).catch(() => [])).filter((f) => !f.includes("node_modules/"));
  const near = (name: RegExp) => files.filter((f) => name.test(path.posix.basename(f)) && f.split("/").length <= 4).slice(0, 40);
  const text = async (f: string): Promise<string> => { const r = await gitRun(["show", `${rev}:${f}`], repo); return r.exit === 0 ? (r.stdout ?? r.out).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n") : ""; };
  const wants = async (f: string): Promise<Record<string, unknown>> => {
    try { return (JSON.parse(await text(f)) as { dependencies?: Record<string, unknown> }).dependencies ?? {}; } catch { return {}; }
  };
  const flutter = async (f: string) => files.some((x) => x.startsWith(f.slice(0, -"pubspec.yaml".length)) && /^lib\/main(?:_\w+)?\.dart$/.test(x.slice(f.length - "pubspec.yaml".length))) && /^dependencies:[^\S\n]*(?:#.*)?\n(?:(?:[ \t#].*)?\n)*?[ \t]+flutter:[^\S\n]*(?:#.*)?\n[ \t]+sdk:[ \t]*["']?flutter\b/m.test(`${await text(f)}\n`);
  const expo = (p: Record<string, unknown>) => !!p.expo && !!p["react-native"], site = (p: Record<string, unknown>) => !expo(p) && WEBSITE.some((w) => p[w]);
  const specs = near(/^pubspec\.yaml$/), lists = near(/^package\.json$/);
  if (specs.includes("pubspec.yaml") && await flutter("pubspec.yaml")) return "flutter";
  if (lists.includes("package.json")) { const p = await wants("package.json"); if (expo(p)) return "mobile"; if (site(p)) return null; }
  const all = await Promise.all(lists.map(wants));
  if (all.some(site)) return null;
  if (all.some(expo)) return "mobile";
  // An example beside a package of Flutter is no app of the project.
  for (const f of specs) if (f !== "pubspec.yaml" && !/(?:^|\/)example\//.test(f) && await flutter(f)) return "flutter";
  if (specs.length || all.some((p) => OTHER_NATIVE.some((n) => p[n])) || !files.some((f) => /(?:^|\/)src\/.+\.kt$/.test(f))) return null;
  const android = await Promise.all(near(/^(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/).map(text));
  return android.some((x) => x.split("\n").some((l) => !/^\s*(?:\/\/|#|\*)/.test(l) && l.includes("com.android.application"))) ? "kotlin" : null;
}
/** Whether the project is an app for phones at this version, made with any of them. */
export const isPhoneApp = async (repo: string, rev: string): Promise<boolean> => (await phoneKind(repo, rev)) !== null;
/** Whether what a request can be tried on shows an app in a frame of a phone, as the guide's script does: also beside a website of the same project. */
export async function opensAsPhone(repo: string, rev: string): Promise<boolean> {
  if (await isPhoneApp(repo, rev)) return true;
  const read = await readPreview(repo, rev);
  if (!read?.ok) return false;
  for (const f of read.preview.command.filter((w) => /\.[cm]?[jt]s$/.test(w))) if (((await gitRun(["show", `${rev}:${f.replace(/^\.\//, "")}`], repo)).stdout ?? "").includes("/phone-frame")) return true;
  return false;
}
/** The kind of app for phones a plan's structure.md makes the project; false when it makes it something else, null when it does not say, or there is none. */
export function plansPhoneKind(structure: string | null): PhoneKind | false | null {
  if (structure === null) return null;
  const kind = standardAsked(structure) ?? /^\W*Kind\W+(\w+)\W*$/im.exec(structure)?.[1]?.toLowerCase();
  return kind === undefined ? null : PHONE_KINDS.find((k) => k === kind) ?? false;
}

export type DockerState = "running" | "stopped" | "missing";
/** Docker as this computer has it: it is asked for its version, and nothing is started or downloaded. */
export async function dockerState(run: typeof sh = sh): Promise<DockerState> {
  try {
    const r = await run(["docker", "version", "--format", "{{.Server.Version}}"], process.cwd(), 20_000, scrubbedEnv());
    return r.exit === 0 && /^\d/.test((r.stdout ?? r.out).trim()) ? "running" : "stopped";
  } catch { return "missing"; }
}
const DOCKER: Record<DockerState, string> = {
  running: "Docker runs on this computer.", stopped: "Docker is on this computer but turned off; opening Docker Desktop turns it on.",
  missing: "Docker is not on this computer; whoever looks after this computer can install Docker Desktop.",
};
/** What can and cannot be done here with such an app, for the run's log before a person reads the plan. `opens`: there is a way to open it in a browser, or the plan makes one. */
export const phoneTools = (docker: DockerState, opens: boolean): string[] => [
  opens ? "This is an app for phones. It is checked and tried in a browser at phone size, up to the final approval."
    : "This is an app for phones, but the project does not say how to open it in a browser, so nobody can try it there. A request can ask for that.",
  `A file to install on an Android phone (APK) cannot be made yet. That step will use Docker, a program that builds the file apart from everything else here. ${DOCKER[docker]}`,
];

/** The same for Flutter and Kotlin: what of their tools is not on this computer, or how such an app is tried here. */
export const toolsLine = (kind: AppKind, missing: readonly string[]): string => missing.length
  ? `This is an app for phones in ${kind === "flutter" ? "Flutter" : "Kotlin"}. Not on this computer: ${missing.join(", ")}. Until that is here nobody can build or try the app, and the final approval says so. Nothing is installed or downloaded for it.`
  : kind === "flutter" ? "This is an app for phones in Flutter. It is built here and tried in a browser at phone size, up to the final approval."
    : "This is an app for phones in Kotlin. It is built and tested here, and QA sees pictures of its screens; nobody can try it in a browser.";

/** CI's look at such an app: without a preview nobody can open it. One that was an app for phones before this change is only told. */
export async function phoneCheck(repo: string, base: string, head: string): Promise<CiCommand | null> {
  const t0 = performance.now();
  // Kotlin has nothing a browser could open: QA sees the pictures its tests make.
  const kind = await phoneKind(repo, head);
  if (kind !== "mobile" && kind !== "flutter") return null;
  const read = await readPreview(repo, head), had = (await phoneKind(repo, base)) === kind;
  const lacks = read?.ok ? null : "`.aidlc/project.json` has no valid `deploy.preview`, so nobody can open this app in a browser. Start its web version there, as the deploy guide shows for an app for phones.";
  return {
    command: PHONE_COMMAND, exit: lacks && !had ? 1 : 0, ms: Math.max(1, Math.round(performance.now() - t0)),
    tail: ["NOTE Only the web version of this app is checked. What a browser does not have (the camera, notifications, the back button of Android) has to be tried on a phone, and nobody has done that.",
      ...(lacks ? [`${had ? "NOTE" : "PROBLEM"} ${lacks}`] : [])].join("\n"),
  };
}
