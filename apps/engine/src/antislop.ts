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
const SKILLS = path.resolve(import.meta.dir, "../vendor");
/**
 * The skills of three roles, each read by that role alone (owner, 23 and 30 Dec 2026): the name the agent sees, and the pinned
 * file behind it. What wins where two of them disagree stands in the role's prompt (`UI_SKILLS`, `CODE_SKILLS`, `SECURITY_SKILLS`).
 */
export const ROLE_SKILLS = {
  designer: {
    "frontend-design.md": "ui-skills/frontend-design/SKILL.md",
    ...Object.fromEntries(["craft-floor", "mode-persuade", "mode-operate", "colorize", "typeset", "layout"].map((f) => [`impeccable-${f}.md`, `ui-skills/impeccable/${f}.md`])),
    ...Object.fromEntries(["products", "colors", "typography", "styles", "landing", "ui-reasoning", "ux-guidelines"].map((f) => [`promax-${f}.csv`, `ui-skills/ui-ux-pro-max/${f}.csv`])),
    "web-guidelines.md": "ui-skills/web-design-guidelines/command.md",
    "unslop.md": "ui-skills/unslop/SKILL.md",
    "unslop-tokens.md": "ui-skills/unslop/tokens.md",
  },
  builder: {
    "ponytail.md": "code-skills/ponytail/SKILL.md",
    "karpathy.md": "code-skills/karpathy/SKILL.md",
    "ecc-api-design.md": "code-skills/ecc/api-design.md",
    "ecc-error-handling.md": "code-skills/ecc/error-handling.md",
    "ecc-postgres.md": "code-skills/ecc/postgres-patterns.md",
    "ecc-migrations.md": "code-skills/ecc/database-migrations.md",
    "pocock-tdd.md": "code-skills/mattpocock/tdd.md",
    "pocock-modules.md": "code-skills/mattpocock/codebase-design.md",
    "superpowers-debugging.md": "code-skills/superpowers/systematic-debugging.md",
    "superpowers-root-cause.md": "code-skills/superpowers/root-cause-tracing.md",
  },
  security: {
    "attack-classes.md": "security-skills/cloudflare/ATTACK-CLASSES.md",
    "attack-client-side.md": "security-skills/cloudflare/CLIENT-SIDE.md",
    "attack-web-auth.md": "security-skills/cloudflare/WEB-PROTOCOL-AND-AUTH.md",
    "attack-data-isolation.md": "security-skills/cloudflare/DATA-ISOLATION-AND-LIFECYCLE.md",
  },
} satisfies Partial<Record<PromptRole, Record<string, string>>>;
export const SKILL_FILES: Record<string, string> = Object.assign({}, ...Object.values(ROLE_SKILLS));

/**
 * One job per skill (owner, 30 Dec 2026: no two with the same function). Of these files the agent gets the opening and the parts named
 * here, a part whole ("all") or only its points that open with these words; the rest does what another of its files already does, or
 * speaks to a person at a chat. A file not named here is given whole.
 */
export const PARTS: Record<string, Readonly<Record<string, "all" | readonly string[]>>> = {
  // How little code. Left out: its levels, switched by a person.
  "ponytail.md": { "Before you write": "all", "The smallest complete change": "all" },
  // Not guessing, and leaving other code alone. Left out: simplicity (ponytail) and working by tests (pocock-tdd).
  "karpathy.md": { "1. Think Before Coding": "all", "3. Surgical Changes": "all" },
  // Charts, stat cards and the measures of an app's frame. Left out: spacing, colour, type, shape, states and motion (modern.md and
  // Impeccable), direction (frontend-design), signs, icons and copy (antislop), and its story video.
  "unslop.md": { "7. Details": ["Charts sit on", "Charts have a hierarchy", "One accent per chart", "Stat cards are numbers", "Vary the sizes", "Pick the chart type"] },
  "unslop-tokens.md": { "App layout": "all" },
};
/** Ends every file given in part. unslop is CC BY 4.0: who made it, and that it was changed, go with each copy. */
const CUT = "\n(Shortened by the Orchestrator: the parts left out are covered by your other files.)\n";
const CREDIT = /^Part of unslop by .*$/m;

/** Real fonts, icons and working parts (vendor/foundation, PRD 19.2) for whoever designs or builds a screen; foundation.md says how to use them. */
const FOUNDATION: Record<string, string> = {
  "foundation.md": "../rules/foundation.md", "foundation-icons.txt": "foundation/icons/icons.txt",
  "foundation-parts.html": "foundation/components/components.html", "foundation-parts.css": "foundation/components/components.css",
};

/** Which files each role gets. The Security Engineer judges no screen and no copy: its skill alone, none of antislop. */
export const SLOP_FILES: Record<PromptRole, readonly string[]> = {
  planner: ["core.md", MODERN],
  architect: ["core.md"],
  designer: ["core.md", "ui.md", "layoutmobile.md", "human.md", MODERN, ...Object.keys(ROLE_SKILLS.designer), ...Object.keys(FOUNDATION)],
  builder: ["core.md", "copywriting.md", "layoutmobile.md", "human.md", "code.md", MODERN, ...Object.keys(ROLE_SKILLS.builder), ...Object.keys(FOUNDATION)],
  qa: ["core.md", "ui.md", MODERN],
  security: Object.keys(ROLE_SKILLS.security),
  planCheck: [],
};

/** What the Solution Architect gets instead while it looks for why the same criterion keeps failing: how to find a cause. */
const CAUSE_FILES: readonly string[] = ["superpowers-debugging.md", "superpowers-root-cause.md"];

/** Parts for a person at a chat: an agent would stop and wait for an answer nobody gives. The prompts cover the direction. */
const FOR_A_CHAT = ["Already installed, and the user asks how to update", "Two Usage Modes", "Direction before layout"];
const MODE_LINE = /^> Apply these rules only when the task generates.*\n/m;

export function slopRules(file: string): string {
  const skill = SKILL_FILES[file] ?? FOUNDATION[file];
  const text = readFileSync(skill ? path.join(SKILLS, skill) : path.join(file === MODERN ? OWN : VENDOR, file), "utf8").replace(/\r\n/g, "\n");
  const parts = PARTS[file];
  if (parts) {
    const given = text.split(/^(?=## )/m).flatMap((part, i) => {
      const keep = i ? parts[part.slice(3, part.indexOf("\n"))] : "all";
      if (!keep) return [];
      return keep === "all" ? [part] : [part.split("\n").filter((l) => !l.startsWith("- ") || keep.some((k) => l.startsWith(`- **${k}`) || l.startsWith(`- ${k}`))).join("\n")];
    }).join("");
    const credit = text.match(CREDIT)?.[0];
    return `${given.trimEnd()}\n${CUT}${credit ? `${credit}\n` : ""}`;
  }
  if (skill) return text;
  return text.replace(MODE_LINE, "").split(/^(?=## )/m).filter((part) => !FOR_A_CHAT.some((t) => part.startsWith(`## ${t}\n`))).join("");
}

/** Puts the role's rules in the run folder and names them. None without a working copy or for a role without rules. */
export function placeSlopRules(role: PromptRole, dir: string, runDir: string, findsCause = false): string[] {
  const files = findsCause ? CAUSE_FILES : SLOP_FILES[role];
  if (!files.length || !existsSync(dir)) return [];
  const at = path.join(dir, runDir, SLOP_DIR);
  rmSync(at, { recursive: true, force: true });
  mkdirSync(at, { recursive: true });
  for (const f of files) writeFileSync(path.join(at, f), slopRules(f));
  return files.map((f) => `${runDir}${SLOP_DIR}/${f}`);
}
export const removeSlopRules = (dir: string, runDir: string) => rmSync(path.join(dir, runDir, SLOP_DIR), { recursive: true, force: true });
