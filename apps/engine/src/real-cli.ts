/**
 * The engine CLI with real agents on Claude Code headless (E2). Every run spends the owner's plan usage or API
 * credit: start it only with the owner's OK for that batch. `bun run check` never runs this file.
 *
 *   bun apps/engine/src/real-cli.ts <command> ... --project <dir> [--model sonnet]
 *
 * Commands, roles and exit codes as in cli.ts. Auth: the person's own Claude Code sign-in (or CLAUDE_CODE_OAUTH_TOKEN);
 * the agent process gets the engine's scrubbed environment, never ANTHROPIC_API_KEY or other keys of this shell.
 */
import { claudeAgents, claudeCli } from "./claude";
import { main } from "./cli";
import { sh } from "./proc";
import { readProject } from "./project";

main(process.argv.slice(2), async (project, opt) => {
  const v = await sh([Bun.which("claude") ?? "claude", "--version"], project, 30_000);
  if (v.exit !== 0) throw new Error(`Claude Code is not available: ${v.out.trim()}`);
  const cfg = await readProject(project);
  return claudeAgents({ runner: claudeCli, model: opt.model || "sonnet", version: v.out.trim().split(/\s+/)[0] ?? "unknown", paths: cfg });
});
