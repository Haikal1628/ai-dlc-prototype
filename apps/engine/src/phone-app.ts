import path from "node:path";
import { standardAsked } from "@starterkit/shared/aidlc/structure";
import type { CiCommand } from "./ci";
import { readPreview } from "./deploy";
import { gitRun, names } from "./git";
import { scrubbedEnv, sh } from "./proc";

/**
 * An app for phones, made with Expo (PRD 19.5): its checks, its preview and QA use its web version at phone size, which asks for no
 * Android tools. A file to install on a phone (APK) is not made yet (A-3), and a run says so when it is planned, not at its end.
 */
export const PHONE_COMMAND = "phone app check";

const WEBSITE = ["next", "nuxt", "astro", "vite", "gatsby", "@angular/core", "@remix-run/react", "@sveltejs/kit", "react-scripts"];
/** Whether the project is one at this version: a package.json asks for Expo and React Native, in a folder of it too, and none for a website. */
export async function isPhoneApp(repo: string, rev: string): Promise<boolean> {
  const lists = (await names(repo, "ls-tree", "-r", "--name-only", rev).catch(() => [])).filter((f) => path.posix.basename(f) === "package.json" && f.split("/").length <= 4 && !f.includes("node_modules/"));
  const wants = async (f: string): Promise<Record<string, unknown>> => {
    const r = await gitRun(["show", `${rev}:${f}`], repo);
    try { return (JSON.parse((r.stdout ?? r.out).replace(/^\uFEFF/, "")) as { dependencies?: Record<string, unknown> }).dependencies ?? {}; } catch { return {}; }
  };
  const phone = (p: Record<string, unknown>) => !!p.expo && !!p["react-native"];
  // The project's own folder decides; only when that has neither do its other ones.
  if (lists.includes("package.json")) { const p = await wants("package.json"); if (phone(p)) return true; if (WEBSITE.some((w) => p[w])) return false; }
  const all = await Promise.all(lists.slice(0, 40).map(wants));
  return all.some(phone) && !all.some((p) => !phone(p) && WEBSITE.some((w) => p[w]));
}
/** Whether what a request can be tried on shows an app in a frame of a phone, as the guide's script does: also beside a website of the same project. */
export async function opensAsPhone(repo: string, rev: string): Promise<boolean> {
  if (await isPhoneApp(repo, rev)) return true;
  const read = await readPreview(repo, rev);
  if (!read?.ok) return false;
  for (const f of read.preview.command.filter((w) => /\.[cm]?[jt]s$/.test(w))) if (((await gitRun(["show", `${rev}:${f.replace(/^\.\//, "")}`], repo)).stdout ?? "").includes("/phone-frame")) return true;
  return false;
}
/** Whether a plan's structure.md makes the project one; null when it does not say, or there is none. */
export function plansPhoneApp(structure: string | null): boolean | null {
  if (structure === null) return null;
  const kind = standardAsked(structure) ?? /^\W*Kind\W+(\w+)\W*$/im.exec(structure)?.[1]?.toLowerCase();
  return kind === undefined ? null : kind === "mobile";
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

/** CI's look at such an app: without a preview nobody can open it. One that was an app for phones before this change is only told. */
export async function phoneCheck(repo: string, base: string, head: string): Promise<CiCommand | null> {
  const t0 = performance.now();
  if (!(await isPhoneApp(repo, head))) return null;
  const read = await readPreview(repo, head), had = await isPhoneApp(repo, base);
  const lacks = read?.ok ? null : "`.aidlc/project.json` has no valid `deploy.preview`, so nobody can open this app in a browser. Start its web version there, as the deploy guide shows for an app for phones.";
  return {
    command: PHONE_COMMAND, exit: lacks && !had ? 1 : 0, ms: Math.max(1, Math.round(performance.now() - t0)),
    tail: ["NOTE Only the web version of this app is checked. What a browser does not have (the camera, notifications, the back button of Android) has to be tried on a phone, and nobody has done that.",
      ...(lacks ? [`${had ? "NOTE" : "PROBLEM"} ${lacks}`] : [])].join("\n"),
  };
}
