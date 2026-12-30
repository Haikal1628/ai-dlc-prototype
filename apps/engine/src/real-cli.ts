/**
 * The engine CLI with real agents on Claude Code headless (E2). Every run spends the owner's plan usage or API
 * credit: start it only with the owner's OK for that batch. `bun run check` never runs this file.
 *
 *   bun apps/engine/src/real-cli.ts <command> ... --project <dir> [--model <name>]   (default: Opus 5.5, the shared AGENT_MODEL)
 *
 * Commands, roles and exit codes as in cli.ts. Auth: the person's own Claude Code sign-in (or CLAUDE_CODE_OAUTH_TOKEN);
 * the agent process gets the engine's scrubbed environment, never ANTHROPIC_API_KEY or other keys of this shell.
 *
 * No cost, time or turn limit, as in the web worker (PRD 1.27): what each step cost stays in the log, and a person stops a
 * run (kill, close). A person may set limits: --max-run-usd <n> only warns (up to $50, recorded in the run's log);
 * --max-turns <n>, --max-minutes <n> or --max-step-usd <n> puts LIMITS on every call, with the given one raised.
 *
 * G2 approved = merged and pushed: main goes to the project's `origin` right after the merge (owner, 17 Dec 2026).
 *
 * `--live` (and `pipeline`) also prints what each agent does while it works: every file it reads, writes or edits, every
 * search and what it says (owner, 18 Dec 2026: "saya mau lihat prosesnya, bukan hanya notifikasi").
 */
import { claudeAgents, claudeCli, cliModel, cliVersion, terminalLimits } from "./claude";
import { main } from "./cli";
import { readProject } from "./project";
import { activityLine } from "./store";

main(process.argv.slice(2), async (project, opt) => {
  const version = await cliVersion(project);
  const cfg = await readProject(project);
  const watch = "live" in opt ? { onActivity: (actor: string, line: string) => console.log(activityLine(actor, line)) } : {};
  return claudeAgents({ runner: claudeCli, model: cliModel(opt), version, paths: cfg, ...terminalLimits(opt), ...watch });
}, { pushTo: "origin" });
