// Sending an approved merge back to the project's source (F-A5, design option B): a project copied from a folder on this
// computer gets main sent back after each merge, never forced; a source that moved or a folder with uncommitted changes
// keeps the merge here and says why; GitHub is off by default; Start empty sends nothing. No network: the GitHub of these
// tests is a server on this computer (`test/helpers/fake-github.ts`).
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import { requestRecord, recordWith } from "@starterkit/shared/aidlc/store";
import { afterEach, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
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
import { askAgainForSettings, guardSyncedSettings, noteTaken, pushSweep, pushToSource, takeSource } from "../../source-push";
import { STARTER_MESSAGE } from "../../new-project-setup";
import { asAppRole } from "../../../../../test/helpers/app-role";
import { type FakeGithub, fakeGithub } from "../../../../../test/helpers/fake-github";
import { trySessionLock } from "../../../../kernel/locks";
import { aidlcFixture } from "./fixture";
import { decideG2 } from "@starterkit/shared/aidlc/run";
import { createFixture } from "@starterkit/engine/src/fixture";
import { withMergeLock } from "@starterkit/engine/src/lock";
import { stubAgents } from "@starterkit/engine/src/stub";
import { advanceRun } from "../../worker";

setDefaultTimeout(60_000);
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
  if (base) rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); // still "" when beforeEach timed out, and rmSync("") empties the working folder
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
    const e = await lastEntry(m.store);
    expect(e.title).toBe(EVENT_TITLES.pushFailed);
    // What the person at the source can do: pull from this project's copy, by its full path, in quotes where it has a space.
    const copy = x.dir.replaceAll("\\", "/");
    expect(e.text).toContain(`run git pull ${copy.includes(" ") ? `"${copy}"` : copy} main`);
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

  it("an untracked file the send would overwrite: nothing is sent, the run says the folder has changes (review I4)", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    writeFileSync(path.join(src, "run-1.txt"), "someone's own file");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBe("dirty");
    expect(readFileSync(path.join(src, "run-1.txt"), "utf8")).toBe("someone's own file");
  });

  it("the run held by the engine's step: the send comes back later instead of failing (review I1)", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    const out = await trySessionLock(db.$client, "aidlcRun", m.runId, () => pushToSource(db, { spaceId: x.spaceId, runId: m.runId }));
    expect(out).toEqual({ held: true, value: null });
    expect(git(src, "rev-parse", "main")).not.toBe(m.sha);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBe("sent");
  });

  it("the project's folder gone: said once, so the sweep stops coming back (review I3)", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    rmSync(x.dir, { recursive: true, force: true });
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBe("noCopy");
    expect(await pushSweep(db, { enqueue: false })).not.toContain(m.runId);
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

describe("a project copied from GitHub, with the server's switch on", () => {
  let github: FakeGithub;
  beforeEach(() => { github = fakeGithub(base); });
  afterEach(() => github.stop());
  const url = "https://github.com/new-order-aidlc/shop.git";
  /** The repository on GitHub with one commit, and a project made from its address. */
  const shop = async () => {
    const there = github.repo("new-order-aidlc", "shop");
    git(sourceRepo(), "push", "-q", there, "main");
    return { there, x: await project(url) };
  };

  /** The job after a merge: it only asks. */
  const ask = async (x: { spaceId: string }, runId: string) => expect(await pushToSource(db, { spaceId: x.spaceId, runId }, { githubPush: true })).toBe("asking");

  it("a request that is done asks, push or hold; nothing leaves this computer until a person pushes (Alvien, 29 Dec 2026)", async () => {
    const { there, x } = await shop(), before = git(there, "rev-parse", "main"), one = await merged(x, 1), two = await merged(x, 2);
    await ask(x, one.runId);
    await ask(x, two.runId);
    expect(await lastEntry(one.store)).toMatchObject({ title: EVENT_TITLES.pushAsked, text: `Merged here. Push it to ${url}, or hold it?` });
    expect(git(there, "rev-parse", "main")).toBe(before);
    expect(github.calls.filter((c) => c.what.includes("receive-pack"))).toEqual([]);
    expect(await pushSweep(db, { enqueue: false, githubPush: true })).toEqual([]);
    // Pushed: up to that request's merge, never the later one that still waits for its own answer.
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: one.runId, again: true }, { githubPush: true })).toBe("sent");
    expect(git(there, "rev-parse", "main")).toBe(one.sha);
    // Held: nothing sent, said with who held it; it can still be pushed.
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: two.runId, hold: "Ana" }, { githubPush: true })).toBe("held");
    expect(await lastEntry(two.store, 2)).toMatchObject({ title: EVENT_TITLES.pushHeld, text: `Merged here and held by Ana: not sent to ${url}. It goes along when a later request is pushed.` });
    expect(git(there, "rev-parse", "main")).toBe(one.sha);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: two.runId, again: true }, { githubPush: true })).toBe("sent");
    expect(git(there, "rev-parse", "main")).toBe(two.sha);
  });

  it("a merge from when the switch was off is asked once it is on", async () => {
    const { x } = await shop(), m = await merged(x);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId }, { githubPush: false })).toBe("githubOff");
    expect(await pushSweep(db, { enqueue: false, githubPush: false })).not.toContain(m.runId);
    expect(await pushSweep(db, { enqueue: false, githubPush: true })).toContain(m.runId);
    await ask(x, m.runId);
  });

  it("Hold on the page: the Product Owner's, only while the run asks", async () => {
    const { x } = await shop(), m = await merged(x), hold = `/v1/spaces/${x.spaceId}/aidlc/runs/${m.runId}/hold`;
    expect((await call("POST", hold, { token: f.token.ana })).status).toBe(409);
    await ask(x, m.runId);
    expect((await call("POST", hold, { token: f.token.rina })).status).toBe(403);
    expect((await call("POST", hold)).status).toBe(401);
    expect((await call("POST", hold, { token: f.token.ana })).status).toBe(202);
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.run_hold"))).length).toBe(1);
    // Push pressed while the hold waits is refused in words.
    expect((await call("POST", hold.replace(/hold$/, "push"), { token: f.token.ana })).status).toBe(409);
  });

  it("from the press until its outcome every page reads that it is under way: what, who and since when (Alvien, 29 Dec 2026)", async () => {
    const { there, x } = await shop(), m = await merged(x), run = `/v1/spaces/${x.spaceId}/aidlc/runs/${m.runId}`;
    const pushing = async (token = f.token.ana) => ((await (await call("GET", run, { token })).json()) as { pushing?: { what: string; who: string; at: number } }).pushing;
    const press = async (what: string) => (await call("POST", `${run}/${what}`, { token: f.token.ana })).status;
    await ask(x, m.runId);
    expect(await pushing()).toBeUndefined();
    const from = Date.now(), before = (await m.store.load(1))!.seq;
    expect(await press("push")).toBe(202);
    const seen = (await pushing())!;
    expect(seen.what).toBe("push");
    expect(seen.who).toStartWith("Ana");
    expect(seen.at).toBeGreaterThanOrEqual(from);
    // Another person of the project reads the same, and a second press is refused in words.
    expect((await call("PUT", `/v1/spaces/${x.spaceId}/members/${f.ids.rina}`, { token: f.token.ana, body: { roles: ["aidlc_member"] } })).ok).toBe(true);
    expect(await pushing(f.token.rina)).toEqual(seen);
    expect(await press("push")).toBe(409);
    expect(await press("hold")).toBe(409);
    // The run's record is untouched: a deploy step at work on it saves as if nothing had happened.
    expect((await m.store.load(1))!.seq).toBe(before);
    // The minute's sweep asks for it again when its job was lost, and the automatic job never clears it.
    expect(await pushSweep(db, { enqueue: false, githubPush: true })).toEqual([m.runId]);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId }, { githubPush: true })).toBeNull();
    expect(await pushing()).toEqual(seen);
    // A failed send ends it too, and a second job for the same press sends nothing.
    github.readOnly();
    const job = { spaceId: x.spaceId, runId: m.runId, again: true, asked: seen.at };
    expect(await pushToSource(db, job, { githubPush: true })).toBe("unreachable");
    expect(await pushing()).toBeUndefined();
    const lines = (await m.store.load(1))!.run.log.length;
    expect(await pushToSource(db, job, { githubPush: true })).toBeNull();
    expect((await m.store.load(1))!.run.log).toHaveLength(lines);
    expect(git(there, "rev-parse", "main")).not.toBe(m.sha);
    expect(await pushSweep(db, { enqueue: false, githubPush: true })).toEqual([]);
  });

  it("gets the merged main sent back with the computer's sign-in, and the run says so with the commit", async () => {
    const { there, x } = await shop();
    const m = await merged(x);
    await ask(x, m.runId);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId, again: true }, { githubPush: true })).toBe("sent");
    expect(git(there, "rev-parse", "main")).toBe(m.sha);
    expect(git(there, "show", "main:run-1.txt")).toBe("run 1");
    const e = await lastEntry(m.store);
    expect(e).toMatchObject({ title: EVENT_TITLES.pushed, version: m.sha, text: `Merged and sent to ${url} as ${m.sha.slice(0, 7)}.` });
    expect(github.calls).toContainEqual({ what: "POST /new-order-aidlc/shop.git/git-receive-pack", signedIn: true });
    // The sign-in stays with git.
    expect(JSON.stringify((await m.store.load(1))!)).not.toContain(github.token);
    expect(git(x.dir, "config", "--local", "--list")).not.toContain(github.token);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId }, { githubPush: true })).toBeNull();
  });

  it("an empty repository gets its first main", async () => {
    const there = github.repo("new-order-aidlc", "shop"), x = await project(url), m = await merged(x);
    await ask(x, m.runId);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId, again: true }, { githubPush: true })).toBe("sent");
    expect(git(there, "rev-parse", "main")).toBe(m.sha);
  });

  it("a repository nobody may write to, or changes made there since: nothing is forced, the run says why", async () => {
    const { there, x } = await shop();
    const m = await merged(x);
    await ask(x, m.runId);
    github.readOnly();
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId, again: true }, { githubPush: true })).toBe("unreachable");
    const other = path.join(base, "other");
    git(base, "clone", "-q", there, other);
    writeFileSync(path.join(other, "other.txt"), "made outside");
    git(other, "add", "-A");
    git(other, "commit", "-q", "-m", "outside");
    git(other, "push", "-q", "origin", "main");
    const before = git(there, "rev-parse", "main");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId, again: true }, { githubPush: true })).toBe("moved");
    expect(git(there, "rev-parse", "main")).toBe(before);
    expect((await lastEntry(m.store)).title).toBe(EVENT_TITLES.pushFailed);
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

  it("GitHub of another owner with the switch on: no sign-in for it, so the run says so and tries nothing (review I5)", async () => {
    const src = sourceRepo();
    const x = await project(src);
    await withSpace(at(x.spaceId), (tx) => tx.update(aidlcProjects).set({ setupSource: { kind: "github", url: "https://github.com/someone-else/nothing", owner: "someone-else", repo: "nothing", empty: false } }).where(eq(aidlcProjects.id, x.projectId)));
    const m = await merged(x);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId }, { githubPush: true })).toBe("noAccess");
    expect((await lastEntry(m.store)).title).toBe(EVENT_TITLES.pushOff);
  });

  it("the sweep finds the same runs as the app's database role, under row level security (review C1)", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    let found: string[] = [];
    await db.transaction(async (tx) => {
      await asAppRole(tx);
      found = await pushSweep(tx, { enqueue: false });
    });
    expect(found).toContain(m.runId);
    // A merge older than the sweep's window is left alone (review I2).
    expect(await pushSweep(db, { enqueue: false, now: () => Date.now() + 8 * 86_400_000 })).not.toContain(m.runId);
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

describe("taking the source's changes into the project's main (design, 23 Dec 2026)", () => {
  const lock = <T,>(f: () => Promise<T>) => f();
  const commitIn = (dir: string, file: string, text: string, msg = "outside") => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", msg);
    return git(dir, "rev-parse", "main");
  };
  const setupOf = (src: string) => ({ kind: "folder", path: src });
  /** A source that already has its own settings, so the setup made no starter commit. */
  const withSettings = () => {
    const src = sourceRepo();
    commitIn(src, ".aidlc/project.json", "{}\n", "settings");
    return src;
  };

  it("fast-forwards main and the folder's files to the source's main, never a merge commit, and says how many commits", async () => {
    const src = withSettings();
    const x = await project(src);
    const theirs = commitIn(src, "made-there.txt", "there");
    const taken = await takeSource(x.dir, setupOf(src), { lock, starter: true });
    expect(taken).toMatchObject({ n: 1, settings: false, sha: theirs });
    expect(git(x.dir, "rev-parse", "main")).toBe(theirs);
    expect(readFileSync(path.join(x.dir, "made-there.txt"), "utf8")).toBe("there");
    // Nothing new to take: nothing happens.
    expect(await takeSource(x.dir, setupOf(src), { lock, starter: true })).toBeNull();
  });

  it("says when the source changed the project's settings", async () => {
    const src = withSettings();
    const x = await project(src);
    commitIn(src, ".aidlc/project.json", "{\"ci\":[]}\n");
    expect((await takeSource(x.dir, setupOf(src), { lock, starter: false }))?.settings).toBe(true);
  });

  it("both changed (a merge here, a commit there): merged in with the app's own commit, the run's merge kept", async () => {
    const src = withSettings();
    const x = await project(src);
    await merged(x);
    const ours = git(x.dir, "rev-parse", "main");
    const theirs = commitIn(src, "made-there.txt", "there");
    expect(await takeSource(x.dir, setupOf(src), { lock, starter: true })).toMatchObject({ n: 1 });
    expect(git(x.dir, "log", "-1", "--format=%P", "main")).toBe(`${ours} ${theirs}`);
  });

  it("only the app's starter commit is new here and no run has a branch: main restarts from the source's, the starter made again on top", async () => {
    const src = sourceRepo();
    const x = await project(src);
    expect(git(x.dir, "log", "-1", "--format=%s", "main")).toBe(STARTER_MESSAGE);
    const theirs = commitIn(src, "made-there.txt", "there");
    const before = git(src, "rev-parse", "main");
    const taken = await takeSource(x.dir, setupOf(src), { lock, starter: true });
    expect(taken).toMatchObject({ n: 1, starter: "redone" });
    expect(git(x.dir, "rev-parse", "main^")).toBe(theirs);
    expect(git(x.dir, "log", "-1", "--format=%s", "main")).toBe(STARTER_MESSAGE);
    expect(readFileSync(path.join(x.dir, ".aidlc/project.json"), "utf8").length).toBeGreaterThan(0);
    expect(readFileSync(path.join(x.dir, "made-there.txt"), "utf8")).toBe("there");
    // Nothing was sent.
    expect(git(src, "rev-parse", "main")).toBe(before);
  });

  it("the source now has its own settings: theirs are taken and the starter is dropped", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const theirs = commitIn(src, ".aidlc/project.json", "{\"theirs\":true}\n");
    expect(await takeSource(x.dir, setupOf(src), { lock, starter: true })).toMatchObject({ starter: "dropped", sha: theirs });
    expect(git(x.dir, "rev-parse", "main")).toBe(theirs);
  });

  it("the starter case once a run has a branch, or before a merge: no restart, the source's main is merged in instead", async () => {
    for (const branch of [false, true]) {
      const src = sourceRepo();
      const x = await project(src);
      const ours = git(x.dir, "rev-parse", "main");
      commitIn(src, "made-there.txt", "there");
      if (branch) git(x.dir, "branch", "aidlc/run-1", "main");
      const theirs = git(src, "rev-parse", "main");
      const taken = await takeSource(x.dir, setupOf(src), { lock, starter: branch });
      expect(taken).not.toBeNull();
      expect(taken?.starter).toBeUndefined();
      // The starter commit the run's branch was made from stays in main's history (review 6: both parents, in order).
      expect(git(x.dir, "log", "-1", "--format=%P", "main")).toBe(`${ours} ${theirs}`);
    }
  });

  it("a source that can't be read, Start empty, or GitHub with the switch off: takes nothing, stops nothing", async () => {
    const src = withSettings();
    const x = await project(src);
    rmSync(src, { recursive: true, force: true });
    expect(await takeSource(x.dir, setupOf(src), { lock, starter: true })).toBeNull();
    expect(await takeSource(x.dir, { kind: "empty" }, { lock, starter: true })).toBeNull();
    expect(await takeSource(x.dir, { kind: "github", url: "https://github.com/new-order-aidlc/nothing", owner: "new-order-aidlc", repo: "nothing", empty: false }, { lock, starter: true, githubPush: false })).toBeNull();
  });

  it("runs under the lock it is given", async () => {
    const src = withSettings();
    const x = await project(src);
    commitIn(src, "made-there.txt", "there");
    let inside = false;
    await takeSource(x.dir, setupOf(src), { lock: async (f) => { inside = true; return f(); }, starter: true });
    expect(inside).toBe(true);
  });

  it("the run's log says what was taken, in a line the page reads back; settings taken before a merge ask the final approval again", async () => {
    const src = withSettings();
    const x = await project(src);
    const m = await merged(x);
    await noteTaken(m.store, 1, { n: 2, settings: true, sha: "c".repeat(40) }, "merge", setupOf(src), 5);
    const e = await lastEntry(m.store);
    expect(e).toMatchObject({ title: EVENT_TITLES.tookSource, version: "c".repeat(40) });
    expect(e.text).toBe(`Took ${src}'s latest main into this project (new commits: 2). It changes the project's settings (.aidlc/project.json), so the final approval is asked again once the checks pass.`);
    // As the engine's sync leaves it: synced, re-checking.
    const rec = (await m.store.load(1))!;
    await m.store.save({ ...rec, run: { ...rec.run, stage: "ci", synced: { sha: "c".repeat(40), by: "Owen", overlap: [] } } }, [], rec.seq);
    await askAgainForSettings(m.store, 1);
    expect((await m.store.load(1))!.run.synced?.overlap).toEqual([".aidlc/project.json"]);
  });

  describe("a sync that brought settings changes asks the final approval again, whoever took them (review 1, 2)", () => {
    /** Run 1's branch with its own change, main with `onMain`, and the engine's sync merge of main into the branch. */
    const synced = async (onMain: Record<string, string>) => {
      const src = withSettings();
      const x = await project(src);
      const m = await merged(x);
      git(x.dir, "checkout", "-q", "-b", "aidlc/run-1");
      commitIn(x.dir, "feature.txt", "run's own");
      git(x.dir, "checkout", "-q", "main");
      for (const [f, text] of Object.entries(onMain)) commitIn(x.dir, f, text, "another run");
      const latest = git(x.dir, "rev-parse", "main");
      git(x.dir, "checkout", "-q", "aidlc/run-1");
      git(x.dir, "merge", "-q", "--no-ff", "-m", "Run 1: synced with main", latest);
      git(x.dir, "checkout", "-q", "main");
      const rec = (await m.store.load(1))!;
      await m.store.save({ ...rec, run: { ...rec.run, stage: "ci", synced: { sha: latest, by: "Owen", overlap: [] } } }, [], rec.seq);
      return { x, m };
    };
    it("main's side changed .aidlc/project.json: it joins the overlap, once", async () => {
      const { x, m } = await synced({ ".aidlc/project.json": "{\"ci\":[]}\n" });
      await guardSyncedSettings(m.store, 1, x.dir);
      await guardSyncedSettings(m.store, 1, x.dir);
      expect((await m.store.load(1))!.run.synced?.overlap).toEqual([".aidlc/project.json"]);
    });
    it("main's side left the settings alone: nothing changes", async () => {
      const { x, m } = await synced({ "other.txt": "x" });
      await guardSyncedSettings(m.store, 1, x.dir);
      expect((await m.store.load(1))!.run.synced?.overlap).toEqual([]);
    });
  });
});

describe("both changed: the app merges the source's main into the project's, never forced, only without a conflict (design, 23 Dec 2026)", () => {
  const lock = <T,>(f: () => Promise<T>) => f();
  const commit = (dir: string, file: string, text: string, msg = "outside") => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", msg);
    return git(dir, "rev-parse", "main");
  };
  const setupOf = (src: string) => ({ kind: "folder", path: src });

  it("merges with a commit of its own (ours first, theirs second), files follow, the source is untouched", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const ours = commit(x.dir, "here.txt", "here");
    const theirs = commit(src, "there.txt", "there");
    const taken = await takeSource(x.dir, setupOf(src), { lock, starter: false });
    expect(taken).toMatchObject({ n: 1, settings: false });
    expect(git(x.dir, "log", "-1", "--format=%P", "main")).toBe(`${ours} ${theirs}`);
    expect(readFileSync(path.join(x.dir, "there.txt"), "utf8")).toBe("there");
    expect(readFileSync(path.join(x.dir, "here.txt"), "utf8")).toBe("here");
    expect(git(src, "rev-parse", "main")).toBe(theirs);
  });

  it("a conflict takes nothing and leaves main where it was", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const ours = commit(x.dir, "index.html", "<p>here</p>");
    commit(src, "index.html", "<p>there</p>");
    expect(await takeSource(x.dir, setupOf(src), { lock, starter: false })).toBeNull();
    expect(git(x.dir, "rev-parse", "main")).toBe(ours);
    expect(readFileSync(path.join(x.dir, "index.html"), "utf8")).toBe("<p>here</p>");
  });

  it("the starter alone is not a settings change; the source's own .aidlc/project.json change is", async () => {
    const src = sourceRepo();
    const x = await project(src);
    commit(x.dir, "here.txt", "here");
    commit(src, "there.txt", "there");
    expect((await takeSource(x.dir, setupOf(src), { lock, starter: false }))?.settings).toBe(false);
    commit(x.dir, "here2.txt", "here");
    commit(src, ".aidlc/project.json", "{\"theirs\":true}\n");
    const second = await takeSource(x.dir, setupOf(src), { lock, starter: false });
    // Both added the file: a conflict, nothing taken. Changing only theirs is the settings case below.
    expect(second).toBeNull();
  });

  it("a project stuck in moved heals at its next run's merge: the app's own merge is never sent unchecked (review 1)", async () => {
    const src = sourceRepo();
    const x = await project(src);
    const m = await merged(x);
    commit(src, "there.txt", "there");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId })).toBe("moved");
    const taken = await takeSource(x.dir, setupOf(src), { lock, starter: true });
    expect(taken).not.toBeNull();
    // Its subject names no folder of this computer (review 2).
    expect(git(x.dir, "log", "-1", "--format=%s", "main")).toMatch(/^Took the source's main into .+'s copy$/);
    expect(git(x.dir, "log", "-1", "--format=%B", "main")).not.toContain(src);
    // The take's merge was never checked: Send again keeps it here.
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId, again: true })).toBe("moved");
    // The next run is built and checked on it; its merge goes, and the earlier run's commit is found there.
    const m2 = await merged(x, 2);
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m2.runId })).toBe("sent");
    expect(readFileSync(path.join(src, "run-1.txt"), "utf8")).toBe("run 1");
    expect(readFileSync(path.join(src, "there.txt"), "utf8")).toBe("there");
    expect(await pushToSource(db, { spaceId: x.spaceId, runId: m.runId, again: true })).toBe("reached");
  });

  it("the source changed its existing settings while the project changed another file: a settings take, said so (review 4)", async () => {
    const src = sourceRepo();
    commit(src, ".aidlc/project.json", "{}\n", "own settings");
    const x = await project(src);
    commit(x.dir, "here.txt", "here");
    const theirs = commit(src, ".aidlc/project.json", "{\"ci\":[]}\n");
    const taken = await takeSource(x.dir, setupOf(src), { lock, starter: false });
    expect(taken).toMatchObject({ n: 1, settings: true });
    expect(git(x.dir, "log", "-1", "--format=%P", "main").split(" ")[1]).toBe(theirs);
    const r = await merged(x);
    await noteTaken(r.store, 1, taken!, "merge", setupOf(src), 9);
    expect((await lastEntry(r.store)).text).toContain("so the final approval is asked again");
  });

  it("runs under the engine's real merge lock: while another holder has it, main stays put", async () => {
    const src = sourceRepo();
    const x = await project(src);
    commit(x.dir, "here.txt", "here");
    commit(src, "there.txt", "there");
    const before = git(x.dir, "rev-parse", "main");
    let take: Promise<unknown> = Promise.resolve();
    await withMergeLock(x.dir, async () => {
      take = takeSource(x.dir, setupOf(src), { lock: (f) => withMergeLock(x.dir, f, { pollMs: 50 }), starter: false });
      await Bun.sleep(1_500);
      expect(git(x.dir, "rev-parse", "main")).toBe(before);
    });
    expect(await take).not.toBeNull();
    expect(git(x.dir, "rev-parse", "main")).not.toBe(before);
  });

  describe("through the worker and the real engine, with stub agents", () => {
    /** A source like a person's project: the sample app without the app's settings, so setup makes the starter. */
    const personal = async () => {
      const dir = path.join(base, `own-${Math.random().toString(36).slice(2, 7)}`);
      await createFixture(dir);
      git(dir, "rm", "-q", ".aidlc/project.json");
      git(dir, "commit", "-q", "-m", "no app settings");
      return dir.replaceAll("\\", "/");
    };
    const deps = { agents: () => stubAgents(), live: true, liveAgents: async () => stubAgents() };
    const drain = async (spaceId: string, runId: string) => {
      for (let i = 0; i < 60; i++) if (!(await advanceRun(db, { spaceId, runId }, deps)).more) return;
      throw new Error("the run did not settle");
    };
    const submit = async (x: { spaceId: string; projectId: string }, n: number) => {
      const store = new PgRunStore({ spaceId: x.spaceId, projectId: x.projectId, on: db });
      const a = requestRecord({ id: n, title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice.", requester: f.ids.ana, at: Date.now() });
      await store.create(a.record, a.events);
      const [run] = await withSpace(at(x.spaceId), (tx) => tx.select().from(aidlcRuns).where(and(eq(aidlcRuns.projectId, x.projectId), eq(aidlcRuns.number, n))));
      return { runId: run!.id, store };
    };
    const approve = async (store: PgRunStore, n: number) => {
      const rec = (await store.load(n))!;
      const next = decideG2(rec.run, { person: "Owen", role: "Approver" }, "approve", "", Date.now(), undefined, rec.run.reviewSha ?? undefined);
      expect(next).not.toBeNull();
      const out = recordWith(rec, next!);
      await store.save(out.record, out.events, rec.seq);
    };

    it("a person's commit before the request and another's while it waits at G2: both reach the source with the run's change", async () => {
      const src = await personal();
      const x = await project(src);
      commit(src, "first.txt", "first person");
      const r = await submit(x, 1);
      await drain(x.spaceId, r.runId);
      expect((await r.store.load(1))!.run.stage).toBe("verified");
      commit(src, "second.txt", "second person");
      await approve(r.store, 1);
      await drain(x.spaceId, r.runId);
      expect((await r.store.load(1))!.run.stage).toBe("merged");
      expect(await pushToSource(db, { spaceId: x.spaceId, runId: r.runId })).toBe("sent");
      expect(readFileSync(path.join(src, "first.txt"), "utf8")).toBe("first person");
      expect(readFileSync(path.join(src, "second.txt"), "utf8")).toBe("second person");
      expect(git(src, "log", "-1", "--format=%s", "main")).toMatch(/^Merge run 1: /);
    });

    it("the source changed its settings while the run waited at G2: the final approval is asked again", async () => {
      const src = await personal();
      commit(src, ".aidlc/project.json", "{\n  \"ci\": [[\"bun\", \"test\"]],\n  \"builderPaths\": [\"src/\", \"test/\"],\n  \"lockedPaths\": [\"test/acceptance/\"],\n  \"maxDiffLines\": 400\n}\n", "own settings");
      const x = await project(src);
      const r = await submit(x, 1);
      await drain(x.spaceId, r.runId);
      expect((await r.store.load(1))!.run.stage).toBe("verified");
      commit(src, ".aidlc/project.json", "{\n  \"ci\": [[\"bun\", \"test\"]],\n  \"builderPaths\": [\"src/\", \"test/\"],\n  \"lockedPaths\": [\"test/acceptance/\"],\n  \"maxDiffLines\": 300\n}\n", "stricter");
      commit(x.dir, "here.txt", "here");
      await approve(r.store, 1);
      await drain(x.spaceId, r.runId);
      const run = (await r.store.load(1))!.run;
      expect(run.stage).toBe("verified");
      expect(run.log.map((e) => e.title)).toContain("Final approval asked again");
    });
  });
});
