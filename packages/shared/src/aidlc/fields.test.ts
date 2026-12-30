import { describe, expect, it } from "vitest";
import { parseEvent, toEvents } from "./events";
import { fieldsOf } from "./plan-summary";
import { buildReady, decideG1, effectApplied, intakeDone, newRun, planReady, triaged, withBaseline } from "./run";
import { logEvents } from "./store";

/** The kinds of work on the Software Engineer's build event (pesanan C3, PRD 1.01 and 12.12: the 3D desk's label). */
describe("fieldsOf", () => {
  it("names each kind of work by path, in a fixed order, once", () => {
    expect(fieldsOf(["src/components/Export.tsx", "src/api/report.ts", "drizzle/0007_export.sql", "src/lib/csv.ts", ".github/workflows/ci.yml"]))
      .toEqual(["frontend", "backend", "database", "devops"]);
    expect(fieldsOf(["apps\\web\\styles\\x.css"])).toEqual(["frontend"]);
    expect(fieldsOf(["src/db/schema.ts", "Dockerfile"])).toEqual(["database", "devops"]);
  });
  it("the cases a review found: browser code is screens, API routes are server logic, setup files are setup (review C3)", () => {
    expect(fieldsOf(["index.html", "script.js"])).toEqual(["frontend"]);
    expect(fieldsOf(["src/hooks/useCart.ts", "src/store/cart.ts"])).toEqual(["frontend"]);
    // Screen file types before folder names (second review): pages under routes/ and modules/ are screens.
    expect(fieldsOf(["src/routes/+page.svelte", "app/routes/_index.tsx", "src/modules/cart/CartView.tsx", "src/components/api/Fetcher.tsx"])).toEqual(["frontend"]);
    // A server's entry file and a site's own config are not screens or setup.
    expect(fieldsOf(["src/main.ts", "app.js", "src/site.config.ts"])).toEqual(["backend"]);
    expect(fieldsOf(["src/features/ops/Panel.tsx"])).toEqual(["frontend"]);
    expect(fieldsOf(["pages/api/users.ts"])).toEqual(["backend"]);
    expect(fieldsOf(["src/features/signup/schema.ts"])).toEqual(["backend"]);
    expect(fieldsOf(["apps/api/src/modules/users/schema.ts", "src/db.ts"])).toEqual(["database"]);
    for (const f of ["compose.yaml", "Dockerfile.dev", "apps/api/deploy/run.sh", "Makefile", ".circleci/config.yml", "vite.config.ts"]) expect(fieldsOf([f])).toEqual(["devops"]);
    expect(fieldsOf(["cypress/e2e/a.cy.ts", "src/test-utils.ts", "./.aidlc/runs/1/x.md"])).toEqual([]);
  });
  it("tests, docs and run files name no field", () => {
    expect(fieldsOf(["test/acceptance/run-1.accept.test.ts", "src/report.test.ts", "README.md", ".aidlc/runs/1/plan.md", "package.json"])).toEqual([]);
  });
});

describe("on the build event", () => {
  const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 };
  const building = () => {
    const r = decideG1(withBaseline(planReady(triaged(intakeDone(newRun({ id: 1, title: "Export", text: "Admins download the report as CSV.", requester: "Rina", at: T }), T), T), T, M), "a".repeat(64)),
      { person: "Owen", role: "Owner" }, "approve", "", T)!;
    return effectApplied(r, { kind: "lock", sha: "d".repeat(40) }, T);
  };
  it("travels with the event, is stored with it and read back; none: no field", () => {
    const r = buildReady(building(), T, M, ["frontend", "backend"]);
    const ev = toEvents(r).at(-1)!;
    expect(ev.fields).toEqual(["frontend", "backend"]);
    expect(logEvents({ run: r, seq: 0, logged: 0 } as Parameters<typeof logEvents>[0]).events.at(-1)!.fields).toEqual(["frontend", "backend"]);
    expect(parseEvent(JSON.parse(JSON.stringify(ev)))).toEqual(ev);
    expect(parseEvent({ ...ev, fields: ["mobile"] })).toBeNull();
    expect(parseEvent({ ...ev, fields: ["backend", "backend"] })).toBeNull();
    expect(parseEvent({ ...ev, fields: [] })).toBeNull();
    expect(toEvents(buildReady(building(), T, M)).at(-1)!.fields).toBeUndefined();
  });
});

/** Pesanan C4 b (PRD 12.11): every agent event that spent money names its model, in the run and in both event logs. */
describe("the model on a priced agent event", () => {
  const T = 1_800_000_000_000, M = { cost: 0.2, ms: 900 };
  it("is the run's model for that agent, kept when the run's models change later; none when not recorded", () => {
    const r = newRun({ id: 2, title: "Export", text: "CSV.", requester: "Rina", at: T, models: { Planner: "claude-opus-5-5", Builder: "claude-opus-5-5", QA: "claude-opus-5-5" } });
    const planned = planReady(triaged(intakeDone(r, T), T), T, M);
    const ev = planned.log.find((e) => e.cost !== undefined)!;
    expect([ev.actor, ev.model]).toEqual(["Planner", "claude-opus-5-5"]);
    const later = { ...planned, models: { ...planned.models, Planner: "claude-sonnet-5-5" } };
    expect(toEvents(later).find((e) => e.cost !== undefined)!.model).toBe("claude-opus-5-5");
    expect(logEvents({ run: later, seq: 0, logged: 0 } as Parameters<typeof logEvents>[0]).events.find((e) => e.cost !== undefined)!.model).toBe("claude-opus-5-5");
    const bare = planReady(triaged(intakeDone(newRun({ id: 3, title: "X", text: "Y.", requester: "Rina", at: T }), T), T), T, M);
    expect(bare.log.find((e) => e.cost !== undefined)!.model).toBeUndefined();
  });
});
