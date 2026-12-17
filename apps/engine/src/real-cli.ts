/**
 * The engine CLI with real agents on Claude Code headless (E2). Every run spends the owner's plan usage or API
 * credit: start it only with the owner's OK for that batch. `bun run check` never runs this file.
 *
 *   bun apps/engine/src/real-cli.ts <command> ... --project <dir> [--model sonnet]
 *
 * Commands, roles and exit codes as in cli.ts. Auth: the person's own Claude Code sign-in (or CLAUDE_CODE_OAUTH_TOKEN);
 * the agent process gets the engine's scrubbed environment, never ANTHROPIC_API_KEY or other keys of this shell.
 *
 * Limits as in the web worker (PRD 0.49, decision 20 row): $1 per run, each agent call's turn and time limit from LIMITS.
 * Only an explicit option raises them: --max-run-usd <n> (up to $50, recorded in the run's log), --max-turns <n>,
 * --max-minutes <n>. None can be switched off.
 *
 * G2 approved = merged and pushed: main goes to the project's `origin` right after the merge (owner, 17 Dec 2026).
 */
import { claudeAgents, claudeCli, cliVersion, raisedLimits } from "./claude";
import { main } from "./cli";
import { readProject } from "./project";

main(process.argv.slice(2), async (project, opt) => {
  const version = await cliVersion(project);
  const cfg = await readProject(project);
  return claudeAgents({ runner: claudeCli, model: opt.model || "sonnet", version, paths: cfg, limits: raisedLimits(opt) });
}, { pushTo: "origin" });
