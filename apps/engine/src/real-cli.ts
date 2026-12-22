/**
 * The engine CLI with real agents on Claude Code headless (E2). Every run spends the owner's plan usage or API
 * credit: start it only with the owner's OK for that batch. `bun run check` never runs this file.
 *
 *   bun apps/engine/src/real-cli.ts <command> ... --project <dir> [--model <name>]   (default: Opus 5.5, the shared AGENT_MODEL)
 *
 * Commands, roles and exit codes as in cli.ts. Auth: the person's own Claude Code sign-in (or CLAUDE_CODE_OAUTH_TOKEN);
 * the agent process gets the engine's scrubbed environment, never ANTHROPIC_API_KEY or other keys of this shell.
 *
 * Limits as in the web worker: each agent call's turn and time limit from LIMITS, and a $1 cost cap per run that only
 * warns (PRD 0.64, decision 20 revised): past it the log says "Over the cost cap" once and the run goes on. Only an
 * explicit option raises them: --max-run-usd <n> (up to $50, recorded in the run's log), --max-turns <n>, --max-minutes <n>, --max-step-usd <n> (a call's own dollar limit).
 *
 * G2 approved = merged and pushed: main goes to the project's `origin` right after the merge (owner, 17 Dec 2026).
 *
 * `--live` (and `pipeline`) also prints what each agent does while it works: every file it reads, writes or edits, every
 * search and what it says (owner, 18 Dec 2026: "saya mau lihat prosesnya, bukan hanya notifikasi").
 */
import { claudeAgents, claudeCli, cliModel, cliVersion, raisedLimits } from "./claude";
import { main } from "./cli";
import { readProject } from "./project";
import { activityLine } from "./store";

main(process.argv.slice(2), async (project, opt) => {
  const version = await cliVersion(project);
  const cfg = await readProject(project);
  const watch = "live" in opt ? { onActivity: (actor: string, line: string) => console.log(activityLine(actor, line)) } : {};
  return claudeAgents({ runner: claudeCli, model: cliModel(opt), version, paths: cfg, limits: raisedLimits(opt), ...watch });
}, { pushTo: "origin" });
