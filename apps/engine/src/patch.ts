import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Actor } from "@starterkit/shared/aidlc/run";
import { safeSketch } from "@starterkit/shared/aidlc/sketch";
import { maskText } from "@starterkit/shared/log-redact";
import { attrsAt, git, PLAIN } from "./git";
import { isRunFile } from "./project";

/**
 * The real change behind a Builder's edit event (PRD 0.59, See the work): the file's unified diff against the run's base,
 * read right after the gate passed it. Redacted the way the log is, then cut at PATCH_CAP characters. No patch (the name
 * only) for a run file, a locked test, a binary or a secret-looking file, whose diff can leak values no redaction pattern
 * knows, nor past the first PATCH_FILES files of one gate step, so one big change cannot blow up the log.
 */
export const PATCH_CAP = 4000;
export const PATCH_FILES = 20;
export const PATCH_CUT = "cut at 4,000 characters, the full change is in the branch";

const SECRET_NAME = [/^\.env/i, /\.(pem|key|p12|pfx)$/i, /^id_rsa/i, /credentials/i, /secret/i];
const under = (file: string, dirs: readonly string[]) => dirs.some((d) => file === d || file.startsWith(d.endsWith("/") ? d : `${d}/`));
export const secretLooking = (file: string) => { const name = file.split("/").pop() ?? file; return SECRET_NAME.some((re) => re.test(name)); };

function cut(raw: string, cap: number, line: string): string {
  const text = maskText(raw);
  if (text.length <= cap) return text;
  const end = text.lastIndexOf("\n", cap);
  return `${text.slice(0, end > 0 ? end : cap)}\n${line}`;
}
const capped = (diff: string) => cut(diff, PATCH_CAP, PATCH_CUT);

/**
 * PRD 0.61, the one exception to "no .aidlc/": a document role's own documents in its own run folder carry their full text
 * after the gate (`doc`), redacted and cut at DOC_CAP characters, for See the work's document view. Never another run
 * file, another run's or another role's document, a secret-looking name, or code.
 */
export const DOC_CAP = 8000;
export const DOC_CUT = "cut at 8,000 characters, the full document is in the branch";
const OWN_DOCS: Partial<Record<Actor, readonly string[]>> = {
  Planner: ["goal-baseline.md", "spec.md", "plan.md", "structure.md"], BusinessAnalyst: ["requirements.md"], Architect: ["architecture-review.md", "structure.md"], Designer: ["design.md", "sketch.svg"],
};
const ownDoc = (file: string, own?: { runId: number; actor: Actor }) =>
  !!own && (OWN_DOCS[own.actor] ?? []).some((name) => file === `.aidlc/runs/${own.runId}/${name}`) && !secretLooking(file);

/** One entry per file, in the gate's order; `patch` only where it may be shown. */
export async function patchesOf(
  dir: string, base: string, files: readonly string[], cfg: { lockedPaths: readonly string[] }, own?: { runId: number; actor: Actor },
): Promise<{ file: string; patch?: string; doc?: string }[]> {
  const out: { file: string; patch?: string; doc?: string }[] = [];
  let shown = 0;
  for (const file of files) {
    if (ownDoc(file, own)) {
      const at = path.join(dir, file);
      // The sketch is a picture: whole and checked, or not shown (a cut one would not draw); never cut like a document.
      const sketch = file.endsWith("/sketch.svg");
      const doc = !existsSync(at) ? undefined : sketch ? safeSketch(maskText(readFileSync(at, "utf8"))) ?? undefined : cut(readFileSync(at, "utf8"), DOC_CAP, DOC_CUT);
      out.push(doc === undefined ? { file } : { file, doc });
      continue;
    }
    if (shown >= PATCH_FILES || isRunFile(file) || under(file, cfg.lockedPaths) || secretLooking(file)) { out.push({ file }); continue; }
    const diff = (await git(dir, attrsAt(base), "diff", ...PLAIN, base, "--", `:(literal)${file}`)).stdout ?? "";
    if (!diff.trim() || /^Binary files |^GIT binary patch/m.test(diff)) { out.push({ file }); continue; }
    shown++;
    out.push({ file, patch: capped(diff) });
  }
  return out;
}
