import { maskText } from "@starterkit/shared/log-redact";
import { git } from "./git";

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
const secretLooking = (file: string) => { const name = file.split("/").pop() ?? file; return SECRET_NAME.some((re) => re.test(name)); };

function capped(diff: string): string {
  const text = maskText(diff);
  if (text.length <= PATCH_CAP) return text;
  const end = text.lastIndexOf("\n", PATCH_CAP);
  return `${text.slice(0, end > 0 ? end : PATCH_CAP)}\n${PATCH_CUT}`;
}

/** One entry per file, in the gate's order; `patch` only where it may be shown. */
export async function patchesOf(dir: string, base: string, files: readonly string[], cfg: { lockedPaths: readonly string[] }): Promise<{ file: string; patch?: string }[]> {
  const out: { file: string; patch?: string }[] = [];
  let shown = 0;
  for (const file of files) {
    if (shown >= PATCH_FILES || file.startsWith(".aidlc/") || under(file, cfg.lockedPaths) || secretLooking(file)) { out.push({ file }); continue; }
    const diff = (await git(dir, "diff", "--no-color", "--no-ext-diff", base, "--", file)).stdout ?? "";
    if (!diff.trim() || /^Binary files |^GIT binary patch/m.test(diff)) { out.push({ file }); continue; }
    shown++;
    out.push({ file, patch: capped(diff) });
  }
  return out;
}
