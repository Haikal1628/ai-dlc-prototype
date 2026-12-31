import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { freePorts, ownPorts, portHolder } from "../src/ports";

// Starting a program takes a tenth of a second or more on Windows, and some tests here start many: bun's own 5 s is too short.
setDefaultTimeout(60_000);

/** Two ports of this computer per project, so its app can be live beside every other project's. */
const made: string[] = [];
const folder = () => { const d = mkdtempSync(path.join(tmpdir(), "aidlc-ports-")); made.push(d); return path.join(d, "ports"); };
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

describe("the two ports of a project", () => {
  test("a project gets one for its test server and one for its live app, and keeps them", () => {
    const dir = folder(), a = ownPorts({ dir, project: "shop" });
    expect([a.production - a.staging, a.staging % 2, a.staging >= 12_000, a.production < 20_000]).toEqual([1, 0, true, true]);
    expect(ownPorts({ dir, project: "shop" })).toEqual(a);
    expect([portHolder(dir, a.staging), portHolder(dir, a.production)]).toEqual(["shop", "shop"]);
  });

  test("no two projects share one, also when the place their search starts at is the same", () => {
    const dir = folder(), first = ownPorts({ dir, project: "shop" });
    rmSync(path.join(dir, String(first.staging)));
    writeFileSync(path.join(dir, String(first.staging)), "clinic"); // another project got there first
    const moved = ownPorts({ dir, project: "shop" });
    expect(moved).toEqual({ staging: first.staging === 19_998 ? 12_000 : first.staging + 2, production: first.staging === 19_998 ? 12_001 : first.production + 2 });
    const all = ["shop", "clinic", "school", "library", "bakery"].map((project) => ownPorts({ dir, project }).staging);
    expect(new Set(all).size).toBe(5);
  });

  test("asked at the same moment from several processes, still no two share one", async () => {
    // Five projects whose search starts at the same pair, so all of them want it.
    const place = (p: string) => createHash("sha256").update(p).digest().readUInt32BE(0) % 4_000;
    const names = Array.from({ length: 60_000 }, (_, i) => `p${i}`).filter((p) => place(p) === place("p0")).slice(0, 5);
    expect([names.length, new Set(names.map((project) => ownPorts({ dir: folder(), project }).staging)).size]).toEqual([5, 1]);
    // Each process asks in twenty folders, one every 25 ms, all of them on the same clock.
    const dir = folder(), rounds = 20, at = Date.now() + 1_500;
    const code = `import { ownPorts } from ${JSON.stringify(path.resolve(import.meta.dir, "../src/ports.ts"))};
      const [dir, project] = process.argv.slice(1), out = [];
      for (let i = 0; i < ${rounds}; i++) { while (Date.now() < ${at} + i * 25) {} out.push(ownPorts({ dir: dir + i, project }).staging); }
      console.log(JSON.stringify(out));`;
    const found = await Promise.all(names.map(async (project) =>
      JSON.parse(await new Response(Bun.spawn([process.execPath, "-e", code, dir, project], { stdout: "pipe", stderr: "inherit" }).stdout).text()) as number[]));
    for (let i = 0; i < rounds; i++) {
      expect(new Set(found.map((ports) => ports[i])).size).toBe(5);
      names.forEach((project, n) => expect(portHolder(dir + i, found[n]![i]!)).toBe(project));
    }
  });

  test("a pair another program uses is given up for good: the project gets the next one, and nobody gets the first again", () => {
    const dir = folder(), first = ownPorts({ dir, project: "shop" }), next = ownPorts({ dir, project: "shop" }, true);
    expect(next).not.toEqual(first);
    expect(ownPorts({ dir, project: "shop" })).toEqual(next);
    expect([portHolder(dir, first.staging), readFileSync(path.join(dir, String(first.staging)), "utf8")]).toEqual([null, ""]);
  });

  test("what answers there now decides: a stranger's port is given up, the project's own app keeps its port", async () => {
    const dir = folder(), first = ownPorts({ dir, project: "shop" });
    const app = Bun.serve({ hostname: "127.0.0.1", port: first.production, fetch: () => new Response("app") });
    try {
      expect(await freePorts({ dir, project: "shop" }, (port) => port === first.production)).toEqual(first);
      const next = await freePorts({ dir, project: "shop" }, () => false);
      expect(next).not.toEqual(first);
      expect(await freePorts({ dir, project: "shop" }, () => false)).toEqual(next);
    } finally { await app.stop(true); }
  });

  test("where nothing tells whether a program answers, the project keeps its pair and no other is used up", async () => {
    const dir = folder(), first = ownPorts({ dir, project: "shop" });
    expect(await freePorts({ dir, project: "shop" }, () => false, async () => null)).toEqual(first);
    expect(readdirSync(dir)).toEqual([String(first.staging)]);
  });

  test("what else lies in the folder is left alone, and a port of nobody has no holder", () => {
    const dir = folder(), a = ownPorts({ dir, project: "shop" });
    writeFileSync(path.join(dir, "notes.txt"), "mine");
    ownPorts({ dir, project: "clinic" });
    expect(readFileSync(path.join(dir, "notes.txt"), "utf8")).toBe("mine");
    expect(portHolder(path.join(dir, "nowhere"), a.staging)).toBeNull();
    expect(portHolder(dir, 3000)).toBeNull();
  });
});
