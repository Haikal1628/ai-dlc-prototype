/** The engine's import and side-effect rules (AGENTS.md §1), as a pure checker the boundaries test runs on files. */
const IMPORT = /(?:import|export)\s[^"'`]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;
const ALLOWED = (spec: string) => spec.startsWith("@starterkit/shared/") || spec.startsWith("node:") || spec === "bun" || spec === "bun:test" || /^\.\.?\//.test(spec);
const INTO_APP = (spec: string) => /(^|\/)(web|api)\//.test(spec) && spec.startsWith("..");

export function violations(files: { f: string; src: string }[], scope: "src" | "test"): string[] {
  const out: string[] = [];
  for (const { f, src } of files) {
    for (const m of src.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? "";
      if (!ALLOWED(spec) || INTO_APP(spec)) out.push(`${f}: imports ${spec}`);
    }
    if (scope === "src" && /\bBun\.serve\s*\(|\.listen\s*\(/.test(src)) out.push(`${f}: opens an HTTP listener`);
    if (scope === "test" && /["']claude["']/.test(src)) out.push(`${f}: starts the Claude CLI`);
    if (scope === "test" && /\bclaudeCli\b/.test(src)) out.push(`${f}: uses the real Claude CLI runner`);
    if (scope === "test" && /\bfetch\s*\(\s*["'`]https?:/.test(src)) out.push(`${f}: reaches the network`);
  }
  return out;
}
