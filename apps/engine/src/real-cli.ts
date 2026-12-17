/**
 * The engine CLI with real agents on Claude Code headless (E2). Every run spends the owner's plan usage or API
 * credit: start it only with the owner's OK for that batch. `bun run check` never runs this file.
 *
 *   bun apps/engine/src/real-cli.ts <command> ... --project <dir> [--model sonnet]
 *
 * Commands, roles and exit codes as in cli.ts. Auth: the person's own Claude Code sign-in (or CLAUDE_CODE_OAUTH_TOKEN);
 * the agent process gets the engine's scrubbed environment, never ANTHROPIC_API_KEY or other keys of this shell.
 */
import { runCost } from "@starterkit/shared/aidlc/run";
import { capped } from "./agents";
import { claudeAgents, claudeCli, cliVersion } from "./claude";
import { main } from "./cli";
import { readProject } from "./project";

/** Decision 20: $1 per run for every agent together. */
const RUN_CAP_USD = 1;

main(process.argv.slice(2), async (project, opt) => {
  const version = await cliVersion(project);
  const cfg = await readProject(project);
  // Every agent of a run shares its $1 (decision 20, PRD 4.5.2); the daily cap lives in the API worker.
  return capped(claudeAgents({ runner: claudeCli, model: opt.model || "sonnet", version, paths: cfg }),
    async (i) => ({ usd: RUN_CAP_USD - runCost(i.run), stop: `The run's budget of $${RUN_CAP_USD} is used up ($${runCost(i.run).toFixed(2)} spent).` }));
});
