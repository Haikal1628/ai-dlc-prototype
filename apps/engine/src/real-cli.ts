/**
 * The engine CLI with real agents on Claude Code headless (E2). Every run spends the owner's plan usage or API
 * credit: start it only with the owner's OK for that batch. `bun run check` never runs this file.
 *
 *   bun apps/engine/src/real-cli.ts <command> ... --project <dir> [--model sonnet]
 *
 * Commands, roles and exit codes as in cli.ts. Auth: the person's own Claude Code sign-in (or CLAUDE_CODE_OAUTH_TOKEN);
 * the agent process gets the engine's scrubbed environment, never ANTHROPIC_API_KEY or other keys of this shell.
 *
 * No limit here, per run or per agent (the owner's choice, 17 Dec 2026): no dollar cap, no turn cap, no kill timer.
 * The cost is still recorded on every step. The API worker keeps its own caps.
 *
 * G2 approved = merged and pushed: main goes to the project's `origin` right after the merge (owner, 17 Dec 2026).
 */
import { claudeAgents, claudeCli, cliVersion } from "./claude";
import { main } from "./cli";
import { readProject } from "./project";

main(process.argv.slice(2), async (project, opt) => {
  const version = await cliVersion(project);
  const cfg = await readProject(project);
  return claudeAgents({ runner: claudeCli, model: opt.model || "sonnet", version, paths: cfg, noSpendCap: true, noLimits: true });
}, { pushTo: "origin" });
