/**
 * What a Figma call really did, read from its `stream-json` log. The team's Figma sign-in reaches every file of the
 * account, so the tool list alone does not keep a call to its project's file: the log does, after the call. Whatever can't
 * be read or paired is refused, never guessed.
 *
 * What this cannot do: it sees a wrong file only after the call touched it, and `use_figma` runs a free script, so the
 * project's own file can lose content (`node.remove()`) without a delete tool on the list.
 */
export const FIGMA_PREFIX = "mcp__figma__";
export interface ToolCall { id: string; name: string; input: Record<string, unknown>; done: boolean; error: boolean; text: string }
export interface ToolLog {
  calls: ToolCall[]; complete: boolean; connected: boolean; failed: boolean; subtype: string; cost: number; ms: number; structured: unknown;
  /** What the CLI itself said last: for a call that failed, why. */
  result: string;
}
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
const textOf = (c: unknown): string => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (typeof obj(p)?.text === "string" ? (obj(p)!.text as string) : "")).join("\n") : "");

/** The whole log, or null when a line is no JSON object, an answer has no question, or it doesn't end in one result. */
export function readToolLog(stdout: string | undefined): ToolLog | null {
  const lines = (stdout ?? "").split(/\r?\n/).filter((l) => l.trim());
  const calls = new Map<string, ToolCall>();
  let init: Record<string, unknown> | null = null, end: Record<string, unknown> | null = null;
  for (const line of lines) {
    let j: Record<string, unknown> | null;
    try { j = obj(JSON.parse(line)); } catch { return null; }
    if (!j || end) return null;
    if (j.type === "system" && j.subtype === "init") init ??= j;
    if (j.type === "result") end = j;
    if (j.type !== "assistant" && j.type !== "user") continue;
    const content = obj(j.message)?.content;
    if (typeof content === "string") continue;
    if (!Array.isArray(content)) return null;
    for (const part of content) {
      const c = obj(part), type = c?.type;
      if (!c || typeof type !== "string") return null;
      if (type === "tool_use") {
        const input = obj(c.input);
        if (typeof c.id !== "string" || typeof c.name !== "string" || !input || calls.has(c.id)) return null;
        calls.set(c.id, { id: c.id, name: c.name, input, done: false, error: false, text: "" });
      } else if (type === "tool_result") {
        const call = calls.get(String(c.tool_use_id));
        if (!call || call.done) return null;
        Object.assign(call, { done: true, error: c.is_error === true, text: textOf(c.content) });
      } else if (/tool/.test(type)) return null; // a kind of tool use this reader does not know
    }
  }
  const cost = num(end?.total_cost_usd);
  if (!init || !end || cost === null) return null;
  const server = Array.isArray(init.mcp_servers) ? init.mcp_servers.map(obj).find((s) => s?.name === "figma") : undefined;
  const all = [...calls.values()];
  return {
    calls: all.filter((c) => c.name !== "StructuredOutput"), complete: all.every((c) => c.done || c.name === "StructuredOutput"),
    connected: server?.status === "connected" || server?.status === "pending", failed: end.is_error === true, subtype: String(end.subtype ?? ""),
    cost, ms: num(end.duration_ms) ?? 0, structured: end.structured_output, result: typeof end.result === "string" ? end.result : "",
  };
}

const FILE_LINK = /figma\.com\/(?:design|file|board|slides|deck|make|proto|spec|site|buzz)\/([0-9A-Za-z]+)(?:\/branch\/([0-9A-Za-z]+))?/gi;
/** Whether an address opens a Figma file's page (any key, an example's too), so is no picture to download. */
export const isFileLink = (url: string): boolean => url.search(FILE_LINK) !== -1;
/** A file's key as Figma's own tools take it; anything shorter is an example ("figma.com/design/pqrs/ExampleFile"). */
export const FILE_KEY = /^[0-9A-Za-z]{22,128}$/;
/** The keys of every Figma file a text links to; a branch is a file of its own. */
export function linkedFiles(text: string): string[] {
  const plain = text.replace(/\\+\//g, "/").replace(/%2F/gi, "/");
  return [...plain.matchAll(FILE_LINK)].flatMap((m) => [m[1]!, ...(m[2] ? [m[2]] : [])]).filter((k) => FILE_KEY.test(k));
}

export type LogProblem = "otherFile" | "tool";
/** The first thing in `calls` that breaks the rules: a Figma file other than `key`, or a tool outside `allowed` that ran. */
export function logProblem(calls: readonly ToolCall[], allowed: readonly string[], key: string | null): LogProblem | null {
  for (const c of calls) {
    if (!c.name.startsWith(FIGMA_PREFIX)) continue;
    const creates = c.name === `${FIGMA_PREFIX}create_new_file`, named = c.input.fileKey;
    // Also when the call was denied or failed: naming another file is reason enough not to trust the rest. A call without
    // a key that Figma refused reached no file; one that it answered did, and nobody knows which.
    if (named === undefined ? !creates && !c.error && allowed.includes(c.name) : named !== key) return "otherFile";
    if ([...linkedFiles(JSON.stringify(c.input)), ...linkedFiles(c.text)].some((k) => k !== key)) return "otherFile";
  }
  return calls.some((c) => !allowed.includes(c.name) && !c.error) ? "tool" : null;
}

const noTokens = (s: string) => s.replace(/\bBearer\s+\S+/gi, "(hidden)").replace(/\bfig[a-z]*_[\w-]+/gi, "(hidden)");
/** The words in a text that have a file key's exact shape (22 letters and digits), tokens left out. */
export const possibleKeys = (s: string): string[] => [...new Set(noTokens(s).match(/(?<![0-9A-Za-z])[0-9A-Za-z]{22}(?![0-9A-Za-z])/g) ?? [])];
/** A tool's words as they may be kept: short, without addresses, tokens, plan keys, emails or other long opaque words. */
export const clean = (s: string): string => noTokens(s)
  .replace(/https?:\/\/\S+/gi, "(address)").replace(/\b(team|organization)::\d+/g, "(hidden)").replace(/\S+@\S+/g, "(hidden)").replace(/[\w.+/=-]{24,}/g, "(hidden)")
  .replace(/\s+/g, " ").trim().slice(0, 160);
