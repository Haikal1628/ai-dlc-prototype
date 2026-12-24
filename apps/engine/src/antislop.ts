import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PromptRole } from "./prompts";

/**
 * The antislop rules (vendor/antislop, a pinned copy) as files an agent reads during its call. Files, not prompt text:
 * Windows refuses a command line over 32,767 characters and the core rules alone pass that.
 */
export const SLOP_DIR = "antislop";
const VENDOR = path.resolve(import.meta.dir, "../vendor/antislop");
/** The owner's own standard (23 Dec 2026): antislop says what to avoid, this what to reach. Not part of the pinned copy. */
export const MODERN = "modern.md";
const OWN = path.resolve(import.meta.dir, "../rules");
const SKILLS = path.resolve(import.meta.dir, "../vendor/ui-skills");
/** The UI skills only the UI/UX Designer reads (owner, 23 Dec 2026): the name the agent sees, and the pinned file behind it. */
export const SKILL_FILES: Record<string, string> = {
  "frontend-design.md": "frontend-design/SKILL.md",
  ...Object.fromEntries(["craft-floor", "mode-persuade", "mode-operate", "colorize", "typeset", "layout"].map((f) => [`impeccable-${f}.md`, `impeccable/${f}.md`])),
  ...Object.fromEntries(["products", "colors", "typography", "styles", "landing", "ui-reasoning", "ux-guidelines"].map((f) => [`promax-${f}.csv`, `ui-ux-pro-max/${f}.csv`])),
  "web-guidelines.md": "web-design-guidelines/command.md",
};

/** Which rules each role gets. The Security Engineer judges no screen and no copy: none. */
export const SLOP_FILES: Record<PromptRole, readonly string[]> = {
  planner: ["core.md", MODERN],
  architect: ["core.md"],
  designer: ["core.md", "ui.md", "layoutmobile.md", "human.md", MODERN, ...Object.keys(SKILL_FILES)],
  builder: ["core.md", "copywriting.md", "layoutmobile.md", "human.md", "code.md", MODERN],
  qa: ["core.md", "ui.md", MODERN],
  security: [],
  planCheck: [],
};

/** Parts for a person at a chat: an agent would stop and wait for an answer nobody gives. The prompts cover the direction. */
const FOR_A_CHAT = ["Already installed, and the user asks how to update", "Two Usage Modes", "Direction before layout"];
const MODE_LINE = /^> Apply these rules only when the task generates.*\n/m;

export function slopRules(file: string): string {
  const skill = SKILL_FILES[file];
  const text = readFileSync(skill ? path.join(SKILLS, skill) : path.join(file === MODERN ? OWN : VENDOR, file), "utf8").replace(/\r\n/g, "\n");
  if (skill) return text;
  return text.replace(MODE_LINE, "").split(/^(?=## )/m).filter((part) => !FOR_A_CHAT.some((t) => part.startsWith(`## ${t}\n`))).join("");
}

/** Puts the role's rules in the run folder and names them. None without a working copy or for a role without rules. */
export function placeSlopRules(role: PromptRole, dir: string, runDir: string): string[] {
  const files = SLOP_FILES[role];
  if (!files.length || !existsSync(dir)) return [];
  const at = path.join(dir, runDir, SLOP_DIR);
  rmSync(at, { recursive: true, force: true });
  mkdirSync(at, { recursive: true });
  for (const f of files) writeFileSync(path.join(at, f), slopRules(f));
  return files.map((f) => `${runDir}${SLOP_DIR}/${f}`);
}
export const removeSlopRules = (dir: string, runDir: string) => rmSync(path.join(dir, runDir, SLOP_DIR), { recursive: true, force: true });
