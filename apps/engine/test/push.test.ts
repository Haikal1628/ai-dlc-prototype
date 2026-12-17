import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { rmSync } from "node:fs";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "../src/engine";
import { sh } from "../src/proc";
import { stubAgents } from "../src/stub";
import { freshProject, track } from "./helpers";

setDefaultTimeout(120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" }, DIMAS: Viewer = { person: "Dimas", role: "Approver" };

async function toG2(e: Engine): Promise<number> {
  const id = (await e.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo that users notice.")).id;
  let r: RunState = await e.advance(id);
  for (let i = 0; i < 10 && r.stage !== "verified"; i++) r = await e.advance(id);
  expect(r.stage).toBe("verified");
  return id;
}

describe("push after G2", () => {
  test("G2 approved: merged, then main pushed to the remote, and the log says so", async () => {
    const dir = await freshProject("push-ok");
    const bare = track(`${dir}-remote.git`);
    rmSync(bare, { recursive: true, force: true });
    expect((await sh(["git", "init", "-q", "--bare", bare], dir)).exit).toBe(0);
    expect((await sh(["git", "remote", "add", "origin", bare], dir)).exit).toBe(0);
    const e = new Engine({ dir, home: `${dir}-home`, agents: stubAgents(), pushTo: "origin" });
    const id = await toG2(e);
    const r = await e.decideG2(id, DIMAS, "approve", "Evidence read");
    expect(r.stage).toBe("merged");
    const local = (await sh(["git", "rev-parse", "main"], dir)).out.trim();
    expect((await sh(["git", "rev-parse", "main"], bare)).out.trim()).toBe(local);
    const ev = (await e.since(id, {})).events;
    expect(ev.at(-1)!.title).toBe("Pushed to the remote");
    expect(ev.at(-1)!.text).toContain(local.slice(0, 7));
  });

  test("a failed push keeps the merge and logs Push failed", async () => {
    const dir = await freshProject("push-none");
    const e = new Engine({ dir, home: `${dir}-home`, agents: stubAgents(), pushTo: "origin" });
    const id = await toG2(e);
    const r = await e.decideG2(id, DIMAS, "approve", "Evidence read");
    expect(r.stage).toBe("merged");
    expect((await sh(["git", "log", "-1", "--format=%s", "main"], dir)).out).toMatch(/Merge run 1/);
    const last = (await e.since(id, {})).events.at(-1)!;
    expect(last.title).toBe("Push failed");
    expect(last.text).toContain("The merge stays on the local main.");
  });

  test("without pushTo nothing is pushed", async () => {
    const dir = await freshProject("push-off");
    const e = new Engine({ dir, home: `${dir}-home`, agents: stubAgents() });
    const id = await toG2(e);
    await e.decideG2(id, DIMAS, "approve", "Evidence read");
    const titles = (await e.since(id, {})).events.map((x) => x.title);
    expect(titles.some((t) => t.startsWith("Push"))).toBe(false);
  });
});
