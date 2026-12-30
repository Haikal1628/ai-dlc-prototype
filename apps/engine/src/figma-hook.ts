/**
 * The guard before each Figma tool runs: Claude Code starts it (`figma.ts`, a PreToolUse hook) with the call on stdin and
 * the one file's key as its argument, and exit code 2 refuses the call. The rule is the log's own (`logProblem`), so a
 * file this lets through is one the log accepts too. The log is still read afterwards.
 */
import { logProblem } from "./figma-log";

let why = "This call could not be read, so it was not made.";
try {
  const { tool_name: name, tool_input: input } = JSON.parse(await Bun.stdin.text()) as { tool_name: string; tool_input: Record<string, unknown> };
  const bad = logProblem([{ id: "", name, input, done: false, error: false, text: "" }], [name], process.argv[2] ?? null);
  why = bad ? "This call names no file or another Figma file. Use only the fileKey the task gives, and no link to any other file." : "";
} catch { /* refused below */ }
if (why) console.error(why);
process.exit(why ? 2 : 0);
