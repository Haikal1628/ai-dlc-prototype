/** The engine's import and side-effect rules (AGENTS.md §1), as a pure checker the boundaries test runs on files. */
const IMPORT = /(?:import|export)\s[^"'`]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;
const ALLOWED = (spec: string) => spec.startsWith("@starterkit/shared/") || spec.startsWith("node:") || spec === "bun" || spec === "bun:test" || /^\.\.?\//.test(spec);
const INTO_APP = (spec: string) => /(^|\/)(web|api)\//.test(spec) && spec.startsWith("..");

/**
 * `tools/` holds programs the engine starts as child processes (the browser check): they may also import playwright-core,
 * the one browser library, and never anything of the engine's own src/ nor an HTTP listener. One tool is a listener by
 * its purpose: the static page server a run's test server uses, on 127.0.0.1 alone, written out so no setting can widen it.
 */
const PAGE_SERVER = "tools/static-page-server.ts";
const TOOL_ALLOWED = (spec: string) => spec === "playwright-core" || spec.startsWith("node:") || spec === "bun" || (/^\.\.?\//.test(spec) && !/(^|\/)src\//.test(spec));

export function violations(files: { f: string; src: string }[], scope: "src" | "test" | "tools"): string[] {
  const out: string[] = [];
  for (const { f, src } of files) {
    for (const m of src.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? "";
      if (scope === "tools" ? !TOOL_ALLOWED(spec) : !ALLOWED(spec) || INTO_APP(spec)) out.push(`${f}: imports ${spec}`);
    }
    const ownServer = f.replace(/\\/g, "/").endsWith(PAGE_SERVER) && src.match(/\bBun\.serve\s*\(/g)?.length === 1 && /Bun\.serve\(\{\s*hostname: "127\.0\.0\.1",/.test(src);
    if (scope !== "test" && !ownServer && /\bBun\.serve\s*\(|\.listen\s*\(|\bcreateServer\s*\(/.test(src)) out.push(`${f}: opens an HTTP listener`);
    if (scope === "test" && /["']claude["']/.test(src)) out.push(`${f}: starts the Claude CLI`);
    if (scope === "test" && /\bclaudeCli\b/.test(src)) out.push(`${f}: uses the real Claude CLI runner`);
    // A server a test starts on this computer (the deploy tests' sample app) is not the network: http://127.0.0.1: only.
    if (scope === "test" && /\bfetch\s*\(\s*["'`](?!http:\/\/127\.0\.0\.1:(?:\$\{|\d))https?:/.test(src)) out.push(`${f}: reaches the network`);
  }
  return out;
}
