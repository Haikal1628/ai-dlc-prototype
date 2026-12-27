import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { rmSync } from "node:fs";
import path from "node:path";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import { EVENT_TITLES, parseTitle, type EventTitleKey } from "@starterkit/shared/aidlc/event-titles";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "../src/engine";
import { Fleet } from "../src/fleet";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject, SCRATCH, track } from "./helpers";

/**
 * Event titles from the engine's side (design ruling on W1): stub runs through a merge, a gate refusal and a queue write
 * every engine title and sentence, and each one has an entry in the shared tables. The run rules' titles are driven in
 * packages/shared (event-titles.test.ts).
 */
setDefaultTimeout(120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" }, DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const ENGINE_KEYS: EventTitleKey[] = ["stepStarted", "appliedToBranch", "gatePassed", "gateRefused", "edited", "ran", "queued", "handoff"];

async function run(name: string, script: StubScript = {}) {
  const dir = await freshProject(name);
  const e = new Engine({ dir, home: `${dir}-home`, agents: stubAgents(script), now: () => 1_800_000_000_000 });
  const id = (await e.submit(RINA, LIGHT.title, LIGHT.text)).id;
  let r: RunState = await e.advance(id);
  for (let i = 0; i < 20 && !["merged", "parked"].includes(r.stage); i++) {
    if (r.stage === "verified") await e.decideG2(id, DIMAS, "approve", "Evidence read");
    r = await e.advance(id);
  }
  return (await e.since(id, {})).events;
}
async function queued() {
  const home = track(path.join(SCRATCH, "titles-fleet-home"));
  rmSync(home, { recursive: true, force: true });
  const fleet = new Fleet({ home, agents: () => stubAgents(), cap: 1 });
  for (const p of ["a", "b"]) fleet.add(p, await freshProject(`titles-${p}`));
  for (const p of ["a", "b"]) await fleet.submit(p, RINA, LIGHT.title, LIGHT.text);
  await fleet.advanceAll();
  const events = await Promise.all(["a", "b"].map(async (p) => {
    const id = (await fleet.runsOf(p))[0]!;
    return (await fleet.with(p, (e) => e.since(id, {}))).events;
  }));
  return events.flat();
}

describe("engine event titles", () => {
  test("every title a stub merge, a gate refusal and a queued run write has an entry, the engine's own included", async () => {
    const events = [...await run("titles-merge"), ...await run("titles-gate", { touchLocked: true }), ...await queued()];
    const titles = events.map((x) => x.title);
    expect([...new Set(titles)].filter((t) => !parseTitle(t))).toEqual([]);
    const seen = new Set(titles.map((t) => parseTitle(t)!.key));
    expect(ENGINE_KEYS.filter((k) => !seen.has(k))).toEqual([]);
    expect(ENGINE_KEYS.every((k) => k in EVENT_TITLES)).toBe(true);
    // Their sentences too (event-texts.ts): only a command's output, an edit's and an agent's own words have no entry.
    const unread = events.filter((x) => x.kind !== "command" && x.kind !== "edit").flatMap((x) => readText(x.text).filter((p) => typeof p === "string" && p.trim()).map((p) => `${x.title}: ${p as string}`));
    expect([...new Set(unread)]).toEqual([]);
  });
});
