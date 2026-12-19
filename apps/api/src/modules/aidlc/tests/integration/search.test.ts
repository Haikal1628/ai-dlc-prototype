// Q8 (decision 28): the search in the AI-DLC bar finds runs, projects and people across the caller's spaces where they
// hold aidlc.view, at most 5 of each, through withSpace (another space's rows never show up).
import { beforeEach, describe, expect, it } from "bun:test";
import { requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { spaceMembers, spaces } from "../../../spaces";
import { aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";
import { eq } from "drizzle-orm";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let a: string, b: string, c: string, thirdSpace: string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const T = Date.now();
async function place(spaceId: string, projectId: string, n: number, title: string) {
  const base = requestRecord({ id: n, title, text: "A request long enough to be one.", requester: f.ids.rina, at: T });
  await new PgRunStore({ spaceId, projectId }).create(base.record, base.events);
}
const find = (q: string, token = f.token.rina) => call("GET", `/v1/aidlc/search?q=${encodeURIComponent(q)}`, { token });
beforeEach(async () => {
  f = await aidlcFixture();
  a = Bun.randomUUIDv7(); b = Bun.randomUUIDv7(); c = Bun.randomUUIDv7(); thirdSpace = Bun.randomUUIDv7();
  await db.insert(spaces).values({ id: thirdSpace, code: "aidlc-third", name: "Third team" });
  await db.insert(aidlcProjects).values([
    { id: a, spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" },
    { id: b, spaceId: f.otherSpaceId, name: "Other app", repoPath: "other-app" },
    { id: c, spaceId: thirdSpace, name: "Billing app", repoPath: "billing-app" },
  ]);
  // Rina is in the third space too, as Owner there; Owen is in the other space only through its members (not Rina's).
  await db.insert(spaceMembers).values([{ spaceId: thirdSpace, userId: f.ids.rina, role: "aidlc_owner" }, { spaceId: f.otherSpaceId, userId: f.ids.owen, role: "aidlc_owner" }]);
  await place(f.spaceId, a, 1, "Export the task list to CSV");
  await place(f.spaceId, a, 12, "Show the due date on each task card");
  await place(f.otherSpaceId, b, 1, "Export invoices to CSV");
});

describe("GET /v1/aidlc/search (Q8)", () => {
  it("finds runs by title words and by number, with or without #, with their project; another space's runs never show up", async () => {
    const s = await json(await find("export"));
    expect(s.runs.map((x: { title: string; projectName: string }) => [x.title, x.projectName])).toEqual([["Export the task list to CSV", "Tasks app"]]);
    expect(JSON.stringify(s)).not.toContain("invoices");
    for (const q of ["12", "#12"]) expect((await json(await find(q))).runs.map((x: { number: number }) => x.number)).toEqual([12]);
  });

  it("finds projects by name in the caller's spaces only", async () => {
    expect((await json(await find("app"))).projects.map((x: { name: string }) => x.name).sort()).toEqual(["Billing app", "Tasks app"]);
  });

  it("people: a member with an AI-DLC role, named with their first role in their most recently active project, and how many more", async () => {
    // Owen: Owner in Tasks app (Rina sees it) and Owner in Other app (Rina doesn't): one project, nothing more.
    const owen = (await json(await find("owen"))).people;
    expect(owen).toEqual([{ id: f.ids.owen, name: "Owen", role: "Owner", projectId: a, projectName: "Tasks app", more: 0 }]);
    // Rina is in Tasks app (runs) and Billing app (none): Tasks app comes first, as the most recently active.
    expect((await json(await find("rina"))).people).toEqual([{ id: f.ids.rina, name: "Rina", role: "Requester", projectId: a, projectName: "Tasks app", more: 1 }]);
    // A run in Billing app, later than any in Tasks app, moves it to first.
    await place(thirdSpace, c, 1, "Send the monthly invoice");
    await db.update(aidlcRuns).set({ updatedAt: new Date(T + 60_000) }).where(eq(aidlcRuns.projectId, c));
    expect((await json(await find("rina"))).people[0]).toMatchObject({ role: "Owner", projectName: "Billing app", more: 1 });
    // A member with no AI-DLC role (Mira, maker) is no one to find here.
    expect((await json(await find("mira"))).people).toEqual([]);
  });

  it("with no activity anywhere, the first project is the first by name", async () => {
    await db.delete(aidlcRuns).where(eq(aidlcRuns.projectId, a));
    expect((await json(await find("rina"))).people[0]).toMatchObject({ projectName: "Billing app", more: 1 });
  });

  it("at most 5 of each kind", async () => {
    for (let n = 20; n < 28; n++) await place(f.spaceId, a, n, `Export batch ${n}`);
    expect((await json(await find("export"))).runs).toHaveLength(5);
  });

  it("a query under 2 or over 80 characters is 400 before the session is read; no session is 401", async () => {
    expect((await call("GET", "/v1/aidlc/search?q=a")).status).toBe(400);
    expect((await call("GET", `/v1/aidlc/search?q=${"x".repeat(81)}`)).status).toBe(400);
    expect((await call("GET", "/v1/aidlc/search?q=ab")).status).toBe(401);
  });

  it("a caller with no AI-DLC space finds nothing", async () => {
    expect(await json(await find("app", f.token.mira))).toEqual({ runs: [], projects: [], people: [] });
  });
});
