/**
 * Format and lint of the files a change touched, with the project's own Prettier and ESLint (PRD 19.4 S-4). Run by the engine as a child
 * process in the project's folder, like a CI command, since the settings and plugins it loads are the project's code:
 *
 *   bun apps/engine/tools/tidy.ts <what.json> <answer.json>
 *
 * It writes nothing in the project. A file main holds is only formatted when it was formatted before, so old code is not rewritten, and
 * only the lint errors it did not have before are told.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

export interface TidyAsk { format: boolean; lint: boolean; /** `base`: the file on main; null: it is new. */ files: { file: string; base: string | null }[] }
/** `formatted`: the new text of each file that was not in format. `broken`: why a tool could not work here, by its name. */
export interface TidyAnswer { formatted: Record<string, string>; problems: string[]; broken: { prettier?: string; eslint?: string } }

interface Prettier {
  getFileInfo(file: string, o: { ignorePath: string; resolveConfig: boolean }): Promise<{ ignored: boolean; inferredParser: string | null }>;
  resolveConfig(file: string, o: { editorconfig: boolean }): Promise<Record<string, unknown> | null>;
  /** Version 2 answers at once, version 3 with a promise. */
  format(text: string, o: Record<string, unknown>): Promise<string> | string;
}
interface Message { ruleId: string | null; severity: number; message: string; line?: number }
interface Linter { isPathIgnored(file: string): Promise<boolean>; lintText(text: string, o: { filePath: string }): Promise<{ messages: Message[] }[]> }

const lf = (t: string) => t.replace(/\r\n/g, "\n");
const said = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n").slice(0, 6).join("\n").slice(0, 600);
const LINTED = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/;

export async function tidy(dir: string, ask: TidyAsk): Promise<TidyAnswer> {
  const out: TidyAnswer = { formatted: {}, problems: [], broken: {} }, from = createRequire(path.join(dir, "package.json"));
  const load = async (name: string) => { const m = (await import(pathToFileURL(from.resolve(name)).href)) as { default?: object }; return { ...m.default, ...m } as unknown; };
  const disk = new Map(ask.files.map((f) => [f.file, readFileSync(path.join(dir, f.file), "utf8")])), texts = new Map([...disk].map(([f, t]) => [f, lf(t)]));
  if (ask.format) {
    try {
      const prettier = (await load("prettier")) as Prettier;
      for (const { file, base } of ask.files) {
        const at = path.join(dir, file), infos = await Promise.all([".prettierignore", ".gitignore"].map((f) => prettier.getFileInfo(at, { ignorePath: path.join(dir, f), resolveConfig: true })));
        if (infos.some((i) => i.ignored || !i.inferredParser)) continue;
        const o = { ...await prettier.resolveConfig(at, { editorconfig: true }), filepath: at }, was = base === null ? null : lf(base);
        if (was !== null) {
          let kept: string | null = null;
          try { kept = lf(await prettier.format(was, o)); } catch { /* main's own file cannot be read: left as it is */ }
          if (kept !== was) continue;
        }
        try {
          const next = lf(await prettier.format(texts.get(file)!, o)), ends = (o as { endOfLine?: unknown }).endOfLine;
          // The line endings the file has stay, or every line of it would read as changed; a new file takes the project's.
          const crlf = was === null && (ends === "lf" || ends === "crlf") ? ends === "crlf" : disk.get(file)!.includes("\r\n");
          if (next !== texts.get(file)) { out.formatted[file] = crlf ? next.replace(/\n/g, "\r\n") : next; texts.set(file, next); }
        } catch (e) {
          // Prettier names the place of a mistake in the file itself; anything else is its own trouble.
          if (!(e as { loc?: unknown }).loc) throw e;
          out.problems.push(`${file}: it cannot be read as code. ${said(e)}`);
        }
      }
    } catch (e) { out.broken.prettier = said(e); }
  }
  if (ask.lint) {
    try {
      const { ESLint } = (await load("eslint")) as { ESLint: new (o: { cwd: string }) => Linter }, eslint = new ESLint({ cwd: dir });
      const errors = async (file: string, text: string) => (await eslint.lintText(text, { filePath: path.join(dir, file) })).flatMap((r) => r.messages).filter((m) => m.severity === 2);
      const key = (m: Message) => `${m.ruleId} ${m.message}`;
      for (const { file, base } of ask.files) {
        if (!LINTED.test(file) || (await eslint.isPathIgnored(path.join(dir, file)))) continue;
        const now = await errors(file, texts.get(file)!);
        if (!now.length) continue;
        const old = base === null ? [] : (await errors(file, lf(base))).map(key);
        for (const m of now) {
          const n = old.indexOf(key(m));
          if (n >= 0) { old.splice(n, 1); continue; }
          out.problems.push(`${file}:${m.line ?? 1}: ${m.message}${m.ruleId ? ` (${m.ruleId})` : ""}`);
        }
      }
    } catch (e) { out.broken.eslint = said(e); }
  }
  return out;
}

if (import.meta.main) {
  const [ask, answer] = process.argv.slice(2);
  writeFileSync(answer!, JSON.stringify(await tidy(process.cwd(), JSON.parse(readFileSync(ask!, "utf8")) as TidyAsk)));
  // A plugin may keep something open; what was asked is done.
  process.exit(0);
}
