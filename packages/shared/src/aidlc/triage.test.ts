import { describe, expect, it } from "vitest";
import { parseEvent, toEvents } from "./events";
import {
  DEFAULT_HIGH_RISK_PATHS, LIGHT_MAX_LINES_EVER, POLICY, buildReady, intakeDone, newRun, pathChangeProblem, rerouteReason, rerouteToFull, touchesHighRisk, triage, triaged,
  upgradeToFull, type RunState, type Viewer,
} from "./run";

/** PRD §5.2, decision 17: a two-layer written rubric. Layer 1 reads the request; layer 2 reads the Builder's diff. */
const T = 1_800_000_000_000;
const RINA: Viewer = { person: "Rina", role: "Owner" };

describe("triage layer 1: from the request, deterministic, the deciding rule shown", () => {
  it("text on the login page is still the login: high risk, full path", () => {
    expect(triage("Fix text on the login page", "The button says Sigin.")).toMatchObject({ path: "full", risk: "High", rule: expect.stringMatching(/login and sessions/) });
  });
  it.each([
    ["Shorten the session timeout", "Sessions end after 30 minutes.", "login and sessions"],
    ["Let support staff edit roles", "Support can assign roles to users.", "permissions and roles"],
    ["Show the invoice total", "The payment page shows the total.", "payments"],
    ["Store the NIK on the profile", "Users enter their NIK.", "personal data"],
    ["Remove old reports", "Delete reports older than a year.", "data migration or deletion"],
    ["Encrypt exported files", "Exports are encrypted at rest.", "security and encryption"],
    ["Rotate the API key", "The mail API key changes every month.", "secrets"],
    ["Run tests before deploy", "Change the GitHub Actions workflow.", "CI or deploy configuration"],
    ["Use a chart library", "Add a dependency for the charts.", "adding a dependency"],
  ])("%s: high risk (%s)", (title, text, category) => {
    expect(triage(title, text)).toMatchObject({ path: "full", risk: "High", rule: expect.stringContaining(category) });
  });
  it("a new feature or a behaviour change takes the full path", () => {
    expect(triage("Add a dark mode toggle", "Users can switch the theme.")).toMatchObject({ path: "full", rule: expect.stringMatching(/new feature or behaviour change/) });
    expect(triage("Add a tooltip with a new label", "A new tooltip explains the field.")).toMatchObject({ path: "full" });
  });
  it("light only for text, labels, colours, icons or config values, with nothing else asked", () => {
    expect(triage("Fix typo in a label", "The label says Recieve.")).toMatchObject({ path: "light", risk: "Low" });
    expect(triage("Make the warning colour darker", "The colour is hard to read.")).toMatchObject({ path: "light" });
    expect(triage("Raise the default page size", "Change the page size config value from 15 to 25.")).toMatchObject({ path: "light" });
  });
  it("a small bug fix is light only with clear reproduction steps; otherwise, and when unclear, full", () => {
    expect(triage("Report page crashes on empty month", "The page crashes when the month has no rows.")).toMatchObject({ path: "light", risk: "Medium" });
    expect(triage("Report page is broken", "Something is wrong with it.")).toMatchObject({ path: "full", rule: expect.stringMatching(/unclear/i) });
    expect(triage("Make it better", "Improve things.")).toMatchObject({ path: "full", rule: expect.stringMatching(/unclear/i) });
  });
});

describe("triage layer 2: from the Builder's diff, deterministic", () => {
  const light = (): RunState => buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 5 });
  it("matches high-risk paths by folder or file name; the default list holds auth, payments, migrations, .github/, manifests and lockfiles", () => {
    expect(DEFAULT_HIGH_RISK_PATHS).toEqual(expect.arrayContaining(["auth", "payments", "migrations", ".github/", "package.json", "bun.lock"]));
    expect(touchesHighRisk("src/auth/session.ts", DEFAULT_HIGH_RISK_PATHS)).toBe("auth");
    expect(touchesHighRisk(".github/workflows/ci.yml", DEFAULT_HIGH_RISK_PATHS)).toBe(".github/");
    expect(touchesHighRisk("apps/web/package.json", DEFAULT_HIGH_RISK_PATHS)).toBe("package.json");
    expect(touchesHighRisk("src/author.ts", DEFAULT_HIGH_RISK_PATHS)).toBeNull();
    // the project's AI-DLC settings, deploy commands included (kontrak G3 section 9), but never a run's own files
    expect(touchesHighRisk(".aidlc/project.json", DEFAULT_HIGH_RISK_PATHS)).toBe(".aidlc/project.json");
    expect(touchesHighRisk(".aidlc\\project.json", DEFAULT_HIGH_RISK_PATHS)).toBe(".aidlc/project.json");
    expect(touchesHighRisk(".aidlc/runs/7/goal-baseline.md", DEFAULT_HIGH_RISK_PATHS)).toBeNull();
    expect(touchesHighRisk("apps/x/.aidlc/project.json", DEFAULT_HIGH_RISK_PATHS)).toBeNull();
    expect(touchesHighRisk("project.json", DEFAULT_HIGH_RISK_PATHS)).toBeNull();
  });
  it("a light diff that touches a high-risk path, or passes 3 files or 100 lines, gives a reason; a small one gives none", () => {
    expect(POLICY).toMatchObject({ lightMaxFiles: 3, lightMaxLines: 100 });
    expect(rerouteReason(light(), ["src/auth/login.ts"], 4, DEFAULT_HIGH_RISK_PATHS)).toMatch(/high-risk path auth/);
    expect(rerouteReason(light(), ["a.ts", "b.ts", "c.ts", "d.ts"], 8, DEFAULT_HIGH_RISK_PATHS)).toMatch(/4 files.*limit of 3/);
    expect(rerouteReason(light(), ["a.ts"], 101, DEFAULT_HIGH_RISK_PATHS)).toMatch(/101 lines.*limit of 100/);
    expect(rerouteReason(light(), ["a.ts", "b.ts"], 20, DEFAULT_HIGH_RISK_PATHS)).toBeNull();
  });
  it("generated files do not count towards 3 files or 100 lines, but a high-risk path among them still moves the run (PRD 5.2)", () => {
    const gen = { files: ["dist/app.js", "dist/app.css"], lines: 300 };
    // 2 written files and 20 written lines, beside 2 generated files of 300 lines: still light
    expect(rerouteReason(light(), ["a.ts", "b.ts", ...gen.files], 320, DEFAULT_HIGH_RISK_PATHS, POLICY, [], gen)).toBeNull();
    // the written part alone is what passes the limits
    expect(rerouteReason(light(), ["a.ts", "b.ts", "c.ts", "d.ts", ...gen.files], 320, DEFAULT_HIGH_RISK_PATHS, POLICY, [], gen)).toMatch(/4 files.*limit of 3/);
    expect(rerouteReason(light(), ["a.ts", "dist/app.js"], 351, DEFAULT_HIGH_RISK_PATHS, POLICY, [], { files: ["dist/app.js"], lines: 250 })).toMatch(/101 lines.*limit of 100/);
    expect(rerouteReason(light(), ["a.ts", "migrations/0001.sql"], 30, DEFAULT_HIGH_RISK_PATHS, POLICY, [], { files: ["migrations/0001.sql"], lines: 20 })).toMatch(/high-risk path migrations/);
  });
  it("over 400 changed lines is never the light path, whatever the project's own limit and generated files included (PRD 5.2)", () => {
    expect(LIGHT_MAX_LINES_EVER).toBe(400);
    const loose = { ...POLICY, lightMaxFiles: 50, lightMaxLines: 1000 };
    expect(rerouteReason(light(), ["a.ts"], 400, DEFAULT_HIGH_RISK_PATHS, loose)).toBeNull();
    expect(rerouteReason(light(), ["a.ts"], 401, DEFAULT_HIGH_RISK_PATHS, loose)).toMatch(/401 lines.*never the light path past 400/);
    expect(rerouteReason(light(), ["a.ts", "dist/app.js"], 410, DEFAULT_HIGH_RISK_PATHS, POLICY, [], { files: ["dist/app.js"], lines: 400 })).toMatch(/410 lines.*never the light path past 400/);
  });
  it("rerouting moves to the Planner and G1, keeps the counters and both attempts' cost, and logs the reason", () => {
    const r0 = { ...light(), ci: 1, totals: { ci: 1, reworks: 0, replans: 0 } };
    const r = rerouteToFull(r0, "The diff touches the high-risk path auth.", T, { cost: 0.2, ms: 5 });
    expect(r).toMatchObject({ stage: "planning", ci: 1, totals: { ci: 1 }, triage: { path: "full", risk: "High" } });
    expect(r.log.map((e) => e.title)).toEqual(expect.arrayContaining(["Change set aside", "Rerouted to the full path"]));
    expect(r.log.find((e) => e.title === "Change set aside")).toMatchObject({ actor: "Builder", cost: 0.2 });
    expect(r.log.find((e) => e.title === "Rerouted to the full path")?.text).toMatch(/auth/);
  });
});

describe("changing the path: the Owner may upgrade, nobody may downgrade", () => {
  const lightBuilding = () => triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T);
  const fullPlanning = () => triaged(intakeDone(newRun({ id: 2, title: "Add a dark mode toggle", text: "Users can switch the theme.", requester: "Rina", at: T }), T), T);
  it("an Owner upgrades a light run to full: Planner, then G1", () => {
    const r = upgradeToFull(lightBuilding(), RINA, "Touches more than it looks", T)!;
    expect(r).toMatchObject({ stage: "planning", triage: { path: "full" } });
    expect(r.log.at(-1)).toMatchObject({ actor: "Owner", person: "Rina", title: "Moved to the full path" });
  });
  it("an Approver cannot upgrade, a full run cannot be upgraded again, and a downgrade is refused for everyone", () => {
    expect(upgradeToFull(lightBuilding(), { person: "Dimas", role: "Approver" }, "x", T)).toBeNull();
    expect(pathChangeProblem({ person: "Dimas", role: "Approver" }, lightBuilding(), "full")).toMatch(/Owner/);
    expect(pathChangeProblem(RINA, fullPlanning(), "full")).toMatch(/already on the full path/);
    expect(pathChangeProblem(RINA, fullPlanning(), "light")).toMatch(/Nobody may move a run from the full path to the light path/);
    expect(pathChangeProblem({ person: "Sari", role: "Admin" }, fullPlanning(), "light")).toMatch(/Nobody/);
  });
});

describe("what a reroute set aside (design ruling on E5.2c)", () => {
  it("the Change set aside entry lists files, line counts and the patch sha256, never the diff; events carry it", () => {
    const r0 = buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 5 });
    const setAside = { files: [{ path: "src/auth/session.ts", lines: 3 }], sha256: "a".repeat(64) };
    const r = rerouteToFull(r0, "The diff touches the high-risk path auth.", T, { cost: 0.2, ms: 5 }, undefined, setAside);
    const entry = r.log.find((e) => e.title === "Change set aside");
    expect(entry?.setAside).toEqual(setAside);
    expect(entry?.text).toMatch(/src\/auth\/session\.ts \(3 lines\)/);
    const ev = toEvents(r).find((e) => e.title === "Change set aside")!;
    expect(ev.setAside).toEqual(setAside);
    expect(parseEvent(JSON.parse(JSON.stringify(ev)))?.setAside).toEqual(setAside);
    expect(parseEvent({ ...JSON.parse(JSON.stringify(ev)), setAside: { files: "x", sha256: 1 } })).toBeNull();
  });
});

describe("design rulings on the E5.6 findings", () => {
  it("F1: keywords are matched on the request's intent, not its reproduction steps", () => {
    const t = triage("Fix the header count when every task is done", "It shows 0 open tasks. Steps: add a task, complete it, look at the header.");
    expect(t).toMatchObject({ path: "light", risk: "Medium" });
    expect(t.rule).not.toMatch(/"add"/);
    expect(triage("Fix typo in the greeting label", "The label says Helo. Steps: sign in, open the home page.")).toMatchObject({ path: "light", risk: "Low" });
    expect(triage("Fix the sign in button colour", "Steps: open the page.")).toMatchObject({ path: "full", risk: "High" });
  });
  it("F3: a reroute replaces the rule; the original triage rule stays in the reroute event only", () => {
    const r0 = buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 5 });
    const before = r0.triage!.rule;
    const r = rerouteToFull(r0, "The diff touches the high-risk path auth (api/auth/session.ts).", T, { cost: 0.2, ms: 5 });
    expect(r.triage?.rule).toBe("Rerouted after the Software Engineer: The diff touches the high-risk path auth (api/auth/session.ts).");
    expect(r.log.find((e) => e.title === "Rerouted to the full path")?.text).toContain(`Triage was: ${before}`);
  });
});
