import { afterAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OWN_PORTS_FILE } from "@starterkit/shared/aidlc/own-ports";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import { portClash } from "../src/deploy";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { stubAgents } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.6 R-4 to its end: two projects made from one repository, whose settings name the same ports, are both live at once. */
setDefaultTimeout(300_000);
const RINA: Viewer = { person: "Rina", role: "Owner" }, DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const SERVE = 'const sha = process.env.AIDLC_DEPLOY_SHA ?? "";\nBun.serve({ hostname: "127.0.0.1", port: Number(process.env.PORT), fetch: () => new Response(sha) });\n';
afterAll(stopServers, 120_000);
async function freePair(): Promise<number> {
  for (;;) {
    const a = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") }), port = a.port!;
    try { const b = Bun.serve({ hostname: "127.0.0.1", port: port + 1, fetch: () => new Response("") }); await b.stop(true); return port; } catch { /* the one beside it is taken */ } finally { await a.stop(true); }
  }
}
const url = (port: number) => `http://127.0.0.1:${port}/health`;
const says = async (port: number) => (await fetch(url(port), { signal: AbortSignal.timeout(3_000) })).text();
async function release(dir: string, title: string): Promise<{ run: RunState; sha: string }> {
  const e = new Engine({ dir, home: `${dir}-home`, agents: stubAgents(), secrets: () => undefined, deployPollMs: 100 });
  let r = await e.advance((await e.submit(RINA, title, "The greeting label has a typo that users notice.")).id);
  for (let i = 0; i < 20 && r.stage !== "g3"; i++) {
    if (r.stage === "verified") await e.decideG2(r.id, DIMAS, "approve", "Evidence read");
    r = await e.advance(r.id);
  }
  return { run: await e.decideG3(r.id, RINA, "release", "Go"), sha: (await git(dir, "rev-parse", "main")).out.trim() };
}

test("two projects from one repository are live side by side, each on its own address", async () => {
  const first = await freshProject("two-live-a"), second = await freshProject("two-live-b"), staging = await freePair(), file = path.join(first, ".aidlc/project.json"), command = ["bun", "deploy/serve.ts"];
  mkdirSync(path.join(first, "deploy"), { recursive: true });
  writeFileSync(path.join(first, "deploy/serve.ts"), SERVE);
  writeFileSync(file, JSON.stringify({ ...(JSON.parse(readFileSync(file, "utf8")) as object), deploy: { staging: { command, health: url(staging) }, production: { command, health: url(staging + 1) }, healthTimeoutSec: 20 } }));
  await git(first, "add", "-A"); await git(first, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "deploy");
  rmSync(second, { recursive: true, force: true });
  await git(path.dirname(first), "clone", "-q", first, second);
  expect(await head(second)).toBe(await head(first));
  // What a person is told when the second is made, and the pair they take.
  const clash = (await portClash(second, { dir: `${first}-home/ports`, project: "second" }, [{ id: "first", name: "First", repo: first }]))!;
  expect(clash.project.name).toBe("First");
  writeFileSync(path.join(second, ".git", OWN_PORTS_FILE), JSON.stringify({ [staging]: clash.own.staging, [staging + 1]: clash.own.production }));
  const a = await release(first, "Fix typo in the greeting label"), b = await release(second, "Fix typo in the label of the greeting");
  expect([a.run.stage, b.run.stage]).toEqual(["live", "live"]);
  expect(a.sha).not.toBe(b.sha);
  expect([await says(staging + 1), await says(clash.own.production)]).toEqual([a.sha, b.sha]);
});
