import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OWN_PORTS_FILE } from "@starterkit/shared/aidlc/own-ports";
import { portClash, readDeploy } from "../src/deploy";
import { deployGuide } from "../src/deploy-guide";
import { git } from "../src/git";
import { portHolder } from "../src/ports";
import { freshProject } from "./helpers";

/** Two projects from one repository, each with ports of its own (PRD 19.6 R-4). */
setDefaultTimeout(300_000);
const command = ["bun", "src/serve.ts"], at = (port: number) => `http://127.0.0.1:${port}/health`;
const deploy = (staging: number, production: string) => ({ staging: { command, health: at(staging) }, production: { command, health: production } });
async function project(name: string, value?: unknown) {
  const dir = await freshProject(`own-ports-${name}`), file = path.join(dir, ".aidlc/project.json");
  if (value !== undefined) {
    writeFileSync(file, JSON.stringify({ ...(JSON.parse(readFileSync(file, "utf8")) as object), deploy: value }));
    await git(dir, "add", "-A");
    await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "deploy");
  }
  return dir;
}
const free: { close: () => void }[] = [];
afterAll(() => { for (const x of free) x.close(); });

describe("a project from a repository that has deploy settings", () => {
  test("is told whose port it names, with a free pair of its own; the other one's port moved away is no clash", async () => {
    const first = await project("first", deploy(24_106, at(24_107))), second = await project("second", deploy(24_106, at(24_107)));
    const ports = { dir: `${second}-home/ports`, project: "second" }, others = [{ id: "none", name: "No settings", repo: await project("none") }, { id: "first", name: "First", repo: first }];
    const clash = (await portClash(second, ports, others))!;
    expect(clash).toMatchObject({ port: 24_107, project: { id: "first", name: "First" }, named: { staging: 24_106, production: 24_107 } });
    expect(clash.own.production - clash.own.staging).toBe(1);
    expect(portHolder(ports.dir, clash.own.staging)).toBe("second");
    writeFileSync(path.join(first, ".git", OWN_PORTS_FILE), JSON.stringify({ 24106: 25_000, 24107: 25_001 }));
    expect(await portClash(second, ports, others)).toBeNull();
  });

  test("no settings, or other ports: nothing to tell", async () => {
    const other = [{ id: "b", name: "B", repo: await project("b", deploy(24_206, at(24_207))) }];
    expect(await portClash(await project("c"), { dir: "unused", project: "c" }, other)).toBeNull();
    expect(await portClash(await project("d", deploy(24_306, "https://app.example.com/health")), { dir: "unused", project: "d" }, other)).toBeNull();
  });
});

describe("the project's own ports", () => {
  test("are read in place of the ones in the settings, also from a run's own folder, and leave the code alone", async () => {
    const dir = await project("moved", deploy(24_406, at(24_407)));
    writeFileSync(path.join(dir, ".git", OWN_PORTS_FILE), JSON.stringify({ 24406: 12_404, 24407: 12_405 }));
    const wt = `${dir}-wt`;
    await git(dir, "worktree", "add", "-q", "--detach", wt, "refs/heads/main");
    for (const repo of [dir, wt]) expect(await readDeploy(repo, "refs/heads/main")).toMatchObject({ ok: true, deploy: { staging: { health: at(12_404) }, production: { health: at(12_405) } } });
    expect((await git(dir, "status", "--porcelain")).out).toBe("");
    // An agent that changes the settings keeps the ports the file names: they are the other project's too.
    const guide = await deployGuide(dir, { dir: `${dir}-home/ports`, project: "moved" });
    expect(guide).toContain("leave the ports in the file as they are");
    expect(guide).toContain(at(24_406));
    expect(guide).not.toContain(at(12_404));
  });
  test("a file nobody can read moves nothing", async () => {
    const dir = await project("broken", deploy(24_506, at(24_507)));
    writeFileSync(path.join(dir, ".git", OWN_PORTS_FILE), "{");
    expect(await readDeploy(dir, "refs/heads/main")).toMatchObject({ deploy: { production: { health: at(24_507) } } });
  });
});
