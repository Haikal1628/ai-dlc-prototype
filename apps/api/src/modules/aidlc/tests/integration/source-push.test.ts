// Sending an approved merge back to the project's source (F-A5, design option B): a project copied from a folder on this
// computer gets main sent back after each merge, never forced; a source that moved or a folder with uncommitted changes
// keeps the merge here and says why; GitHub is off by default; Start empty sends nothing. Local folders only: no network.
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import { requestRecord, recordWith } from "@starterkit/shared/aidlc/store";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { withSpace } from "../../../spaces";
import { setupProjectJob } from "../../new-project";
import { reposRoot } from "../../service";
import { aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { pushSweep, pushToSource } from "../../source-push";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let base = "";
const made: string[] = [];
const git = (cwd: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
const sourceRepo = () => {
  const dir = path.join(base, `src-${Math.random().toString(36).slice(2, 7)}`);
  mkdirSync(dir);
  git(dir, "init", "-q", "-b", "main");
  writeFileSync(path.join(dir, "index.html"), "<p>hi</p>");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "init");
  return dir.replaceAll("\\", "/");
};
const at = (spaceId: string) => ({ spaceIds: [spaceId], userId: null });

/** A project made through New project and its setup job, so its folder is a real copy of `location`. */
async function project(location: string | null) {
  const name = `sp ${Math.random().toString(36).slice(2, 8)}`;
  made.push(name.replace(" ", "-"));
  const out = (await (await call("POST", "/v1/aidlc/projects", { token: f.token.ana, body: { name, location } })).json()) as { spaceId: string; project: { id: string } };
  await setupProjectJob(db, { spaceId: out.spaceId, projectId: out.project.id, by: f.ids.ana });
  const [row] = await withSpace(at(out.spaceId), (tx) => tx.select().from(aidlcProjects).where(eq(aidlcProjects.id, out.project.id)));
  return { spaceId: out.spaceId, projectId: out.project.id, dir: path.join(reposRoot()!, row!.repoPath) };
}

/** Run `n`, merged: its merge commit on the project's main (the engine's subject) and "Merged" in its log. */
async function merged(x: { spaceId: string; projectId: string; dir: string }, n = 1) {
  writeFileSync(path.join(x.dir, `run-${n}.txt`), `run ${n}`);
  git(x.dir, "add", "-A");
  git(x.dir, "commit", "-q", "-m", `Merge run ${n}: change ${n}`);
  const sha = git(x.dir, "rev-parse", "main");
  const store = new PgRunStore({ spaceId: x.spaceId, projectId: x.projectId, on: db });
  const a = requestRecord({ id: n, title: `change ${n}`, text: "t", requester: f.ids.ana, at: 1 });
  await store.create(a.record, a.events);
  const rec = (await store.load(n))!;
  const out = recordWith(rec, { ...rec.run, stage: "merged", applying: null, log: [...rec.run.log, { actor: "Orchestrator", title: EVENT_TITLES.merged, text: `Merged into main as ${sha.slice(0, 7)}.`, at: 2 }] });
  await store.save(out.record, out.events, rec.seq);
  const [run] = await withSpace(at(x.spaceId), (tx) => tx.select().from(aidlcRuns).where(and(eq(aidlcRuns.projectId, x.projectId), eq(aidlcRuns.number, n))));
  return { runId: run!.id, sha, store };
}
const lastEntry = async (store: PgRunStore, n = 1) => (await store.load(n))!.run.log.at(-1)!;

beforeEach(async () => {
  f = await aidlcFixture();
  base = realpathSync(mkdtempSync(path.join(tmpdir(), "aidlc-push-")));
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
  for (const slug of made.splice(0)) rmSync(path.join(reposRoot()!, slug), { recursive: true, force: true });
});

describe("a project copied from a folder on this computer", () => {
  it("gets the merged main sent back, its files updated there, and the run says so with the commit", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBe("sent");
    expect(git(src, "rev-parse", "main")).toBe(m.sha);
    expect(readFileSync(path.join(src, "run-1.txt"), "utf8")).toBe("run 1");
    const e = await lastEntry(m.store);
    expect(e).toMatchObject({ title: EVENT_TITLES.pushed, version: m.sha, text: `Merged and sent to ${src} as ${m.sha.slice(0, 7)}.` });
    // Done: a second job changes nothing.
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBeNull();
  });

  it("a source with changes made there since: the merge stays here, nothing is forced, the run says why", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    writeFileSync(path.join(src, "other.txt"), "made outside");
    git(src, "add", "-A");
    git(src, "commit", "-q", "-m", "outside");
    const before = git(src, "rev-parse", "main");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBe("moved");
    expect(git(src, "rev-parse", "main")).toBe(before);
    expect((await lastEntry(m.store)).title).toBe(EVENT_TITLES.pushFailed);
  });

  it("a folder with uncommitted changes: nothing is sent and the changes stay", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    writeFileSync(path.join(src, "index.html"), "<p>being edited</p>");
    const before = git(src, "rev-parse", "main");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBe("dirty");
    expect(git(src, "rev-parse", "main")).toBe(before);
    expect(readFileSync(path.join(src, "index.html"), "utf8")).toBe("<p>being edited</p>");
  });

  it("after a crash between the push and its line: the commit is found there and recorded, never sent twice", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    git(x.dir, "push", "-q", src, "main:main");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBe("reached");
    expect((await lastEntry(m.store)).title).toBe(EVENT_TITLES.pushed);
  });

  it("a run whose merge went along with a later run's send is recorded as reached", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const one = await merged(x, 1);
    const two = await merged(x, 2);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: two.runId })).toBe("sent");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: one.runId })).toBe("reached");
    expect(git(src, "rev-parse", "main")).toBe(two.sha);
  });

  it("sends the commit it checked, even when main moves after the check", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    const out = await pushToSource(db, { spaceId: x.spaceId, runId: m.runId }, {
      afterCheck: async () => {
        writeFileSync(path.join(x.dir, "late.txt"), "late");
        git(x.dir, "add", "-A");
        git(x.dir, "commit", "-q", "-m", "late");
      },
    });
    expect(out).toBe("sent");
    expect(git(src, "rev-parse", "main")).toBe(m.sha);
    expect((await lastEntry(m.store)).version).toBe(m.sha);
  });

  it("the engine writing the run's log at the same moment: the line is written again on the new log, the push is not repeated", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    let pushes = 0;
    const out = await pushToSource(db, { spaceId: x.spaceId, runId: m.runId }, {
      beforeWrite: async () => {
        pushes++;
        if (pushes > 1) return;
        const rec = (await m.store.load(1))!;
        const o = recordWith(rec, { ...rec.run, log: [...rec.run.log, { actor: "Orchestrator", title: "Test server stopped", text: "x", at: 3 }] });
        await m.store.save(o.record, o.events, rec.seq);
      },
    });
    expect(out).toBe("sent");
    const log = (await m.store.load(1))!.run.log;
    expect(log.filter((e) => e.title === EVENT_TITLES.pushed)).toHaveLength(1);
    expect(log.some((e) => e.title === "Test server stopped")).toBe(true);
  });
});

describe("what sends nothing", () => {
  it("Start empty: no source, so no line", async () => {
    const x = await project(null);
    const m = await merged(x);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBeNull();
    expect((await lastEntry(m.store)).title).toBe(EVENT_TITLES.merged);
  });

  it("GitHub while the server's setting is off: the run says so, nothing leaves this computer", async () => {
    const src = sourceRepo();
    const x = await project(src);
    await withSpace(at(x.spaceId), (tx) => tx.update(aidlcProjects).set({ setupSource: { kind: "github", url: "https://github.com/new-order-aidlc/nothing", owner: "new-order-aidlc", repo: "nothing", empty: false } }).where(eq(aidlcProjects.id, x.projectId)));
    const m = await merged(x);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId }, { githubPush: false })).toBe("githubOff");
    expect((await lastEntry(m.store))).toMatchObject({ title: EVENT_TITLES.pushOff, text: "Merged here. Sending to GitHub is turned off on this server." });
  });

  it("the sweep finds merges with no line yet, of folder and GitHub projects only", async () => {
    const src = sourceRepo();
    const x = await project(src), y = await project(null);
    const m = await merged(x), n = await merged(y);
    const found = await pushSweep(db, { enqueue: false });
    expect(found).toContain(m.runId);
    expect(found).not.toContain(n.runId);
    await pushToSource(db, { spaceId: x.spaceId, runId: m.runId });
    expect(await pushSweep(db, { enqueue: false })).not.toContain(m.runId);
  });
});

describe("Send again", () => {
  it("the Product Owner sends a merge that didn't reach the source again; others can't; nothing to send again is 409", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    const url = `/v1/spaces/${x.spaceId}/aidlc/runs/${m.runId}/push`;
    expect((await call("POST", url, { token: f.token.ana })).status).toBe(409);
    writeFileSync(path.join(src, "index.html"), "<p>being edited</p>");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBe("dirty");
    expect((await call("POST", url, { token: f.token.rina })).status).toBe(403);
    expect((await call("POST", url)).status).toBe(401);
    const r = await call("POST", url, { token: f.token.ana });
    expect(r.status).toBe(202);
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.run_push"))).length).toBe(1);
    git(src, "checkout", "--", "index.html");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId, again: true })).toBe("sent");
    expect(git(src, "rev-parse", "main")).toBe(m.sha);
  });
});
