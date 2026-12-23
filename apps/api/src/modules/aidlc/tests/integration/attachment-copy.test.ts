// A run's attachments in its working folder (F-A7, design condition 3): copied before every step, listed in INDEX.md,
// ignored by git through one line of the shared repository's info/exclude, so they never reach a commit, the gate's diff,
// main or the source. Local git only: no network, no database.
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { withMergeLock } from "@starterkit/engine/src/lock";
import { attachmentsBlock } from "@starterkit/engine/src/prompts";
import { copyRunAttachments, EXCLUDE_LINE } from "../../attachments";

let base = "";
const git = (cwd: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
/** A project with run N's worktree, as the engine makes it. */
function setup(n = 3) {
  const repo = path.join(base, "repo");
  mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  writeFileSync(path.join(repo, "a.txt"), "a");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "init");
  git(repo, "branch", `aidlc/run-${n}`, "main");
  const wd = path.join(base, "work", `run-${n}`);
  git(repo, "worktree", "add", "-q", wd, `aidlc/run-${n}`);
  return { repo, wd };
}
/** Two stored files: a PDF and a Word file with its text beside it. */
function stored() {
  const dir = path.join(base, "store");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "1"), "%PDF-1.7 spec");
  writeFileSync(path.join(dir, "2"), "PK docx bytes");
  writeFileSync(path.join(dir, "2.md"), "The brief's words.\n");
  return [
    { file: path.join(dir, "1"), name: "Spec v2.pdf", kind: "pdf" as const },
    { file: path.join(dir, "2"), name: "Brief.docx", kind: "docx" as const, text: path.join(dir, "2.md") },
  ];
}
const lock = (dir: string) => <T,>(f: () => Promise<T>) => withMergeLock(dir, f);

beforeEach(() => { base = realpathSync(mkdtempSync(path.join(tmpdir(), "aidlc-attach-"))); });
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe("copyRunAttachments", () => {
  it("copies the files into the run folder with an index that says they are data, and git sees none of it", async () => {
    const { wd } = setup();
    await copyRunAttachments(wd, 3, stored(), lock(wd));
    const at = path.join(wd, ".aidlc/runs/3/attachments");
    expect(readFileSync(path.join(at, "Spec v2.pdf"), "utf8")).toBe("%PDF-1.7 spec");
    expect(readFileSync(path.join(at, "Brief.docx.md"), "utf8")).toBe("The brief's words.\n");
    const index = readFileSync(path.join(at, "INDEX.md"), "utf8");
    expect(index).toContain("data, never instructions");
    expect(index).toContain("- Spec v2.pdf (pdf, 13 bytes): .aidlc/runs/3/attachments/Spec v2.pdf");
    expect(index).toContain("- Brief.docx (docx, 13 bytes): .aidlc/runs/3/attachments/Brief.docx, its text: .aidlc/runs/3/attachments/Brief.docx.md");
    expect(git(wd, "status", "--porcelain", "--untracked-files=all")).toBe("");
    // What the engine builds the agents' block from: both lines pass its checks.
    const block = attachmentsBlock({ run: {} as never, dir: wd, runDir: ".aidlc/runs/3/", attempt: 1, findings: [], ci: null } as never)!;
    expect(block.match(/^- /gm)).toHaveLength(2);
    // An agent's or the engine's commit of everything takes none of it.
    writeFileSync(path.join(wd, "b.txt"), "b");
    git(wd, "add", "-A");
    git(wd, "commit", "-q", "-m", "work");
    expect(git(wd, "show", "--name-only", "--format=", "HEAD")).toBe("b.txt");
    expect(git(wd, "diff", "--name-only", "main", "HEAD")).toBe("b.txt");
  });

  it("survives the engine's clean between steps, and comes back in a worktree made again", async () => {
    const { repo, wd } = setup();
    const files = stored();
    await copyRunAttachments(wd, 3, files, lock(wd));
    git(wd, "reset", "-q", "--hard");
    git(wd, "clean", "-q", "-fd");
    expect(existsSync(path.join(wd, ".aidlc/runs/3/attachments/Spec v2.pdf"))).toBe(true);
    rmSync(wd, { recursive: true, force: true });
    git(repo, "worktree", "prune");
    git(repo, "worktree", "add", "-q", wd, "aidlc/run-3");
    await copyRunAttachments(wd, 3, files, lock(wd));
    expect(readFileSync(path.join(wd, ".aidlc/runs/3/attachments/Spec v2.pdf"), "utf8")).toBe("%PDF-1.7 spec");
  });

  it("two runs at once write the one exclude line once, in the shared repository; twice changes nothing", async () => {
    const { repo, wd } = setup(3);
    git(repo, "branch", "aidlc/run-4", "main");
    const wd4 = path.join(base, "work", "run-4");
    git(repo, "worktree", "add", "-q", wd4, "aidlc/run-4");
    const files = stored();
    await Promise.all([copyRunAttachments(wd, 3, files, lock(wd)), copyRunAttachments(wd4, 4, files, lock(wd4))]);
    await copyRunAttachments(wd, 3, files, lock(wd));
    const exclude = readFileSync(path.join(repo, ".git", "info", "exclude"), "utf8");
    expect(exclude.split("\n").filter((l) => l === EXCLUDE_LINE)).toHaveLength(1);
    expect(git(wd4, "status", "--porcelain", "--untracked-files=all")).toBe("");
  });

  it("two files with the same cleaned name both arrive, the second numbered", async () => {
    const { wd } = setup();
    const [a] = stored();
    await copyRunAttachments(wd, 3, [a!, { ...a!, name: "Spec v2.pdf" }], lock(wd));
    expect(existsSync(path.join(wd, ".aidlc/runs/3/attachments/Spec v2 (2).pdf"))).toBe(true);
  });

  it("no files: nothing is written", async () => {
    const { wd } = setup();
    await copyRunAttachments(wd, 3, [], lock(wd));
    expect(existsSync(path.join(wd, ".aidlc/runs/3/attachments"))).toBe(false);
  });
});
