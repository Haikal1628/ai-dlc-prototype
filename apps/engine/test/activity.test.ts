import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { newRun, type Viewer } from "@starterkit/shared/aidlc/run";
import { BLOCK_MAX, redactActivity } from "../src/activity";
import type { AgentInput } from "../src/agents";
import { claudeAgents, type Runner } from "../src/claude";
import { Engine } from "../src/engine";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/**
 * What an agent does while it works, for the web's "See the work" (PRD 12.11 "PoC nyata", pesanan A5): every line leaves
 * the engine through `onActivity(runId, actor, line)` already censored (NFR-02), and is never a run event.
 * Every secret below is made up for the test.
 */
setDefaultTimeout(300_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const FAKE = { github: "ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8", bearer: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJlLXRlc3Q" };

describe("redactActivity: secrets, tokens and personal data never leave the engine", () => {
  test("token shapes, key=value secrets, authorization headers, emails and phone numbers are censored", () => {
    const line = [
      `Says: I found the token ${FAKE.github} in the config`,
      `+ API_KEY=sk-test-51Habcdefghijklmnop`,
      `+ password: "hunter2-not-real"`,
      `+ Authorization: Bearer ${FAKE.bearer}`,
      `+ DATABASE_URL=postgres://app:s3cretpw@127.0.0.1:5432/app`,
      `+ contact rina.putri@example.co.id or +62 812-3456-7890`,
      `+ otpauth://totp/App:rina?secret=JBSWY3DPEHPK3PXP`,
    ].join("\n");
    const out = redactActivity(line);
    for (const leaked of [FAKE.github, "sk-test-51Habcdefghijklmnop", "hunter2-not-real", FAKE.bearer, "s3cretpw", "rina.putri@example.co.id", "812-3456-7890", "JBSWY3DPEHPK3PXP"]) expect(out, leaked).not.toContain(leaked);
    expect(out.match(/\[redacted\]/g)!.length).toBeGreaterThanOrEqual(8);
    // what is not a secret stays readable: the words, the key names, the host
    expect(out).toContain("Says: I found the token");
    expect(out).toContain("API_KEY=");
    expect(out).toContain("@127.0.0.1:5432/app");
  });
  test("a block about a secret-looking file keeps its header only", () => {
    const out = redactActivity("Writing .env.local (2 lines)\n+ PLAIN=value-with-no-known-shape\n+ OTHER=also-plain");
    expect(out).toBe("Writing .env.local (2 lines)\n  [redacted]");
    expect(redactActivity("Reading config/credentials.json")).toBe("Reading config/credentials.json");
  });
  test("ordinary work is left as it is", () => {
    const line = "Editing src/farewell.ts (1 line replaced by 1)\n- return `Bye, ${name}`;\n+ return `Goodbye, ${name}`;";
    expect(redactActivity(line)).toBe(line);
  });
});

describe("engine: onActivity (pesanan A5)", () => {
  test("lines reach onActivity with the run and the agent, censored; none becomes a run event or moves seq", async () => {
    const dir = await freshProject("activity");
    const inner = stubAgents();
    const say = (k: "builder" | "qa") => async (i: AgentInput) => { i.onActivity?.(`Says: using the token ${FAKE.github} now`); return inner[k](i as never) as never; };
    const agents = { ...inner, builder: say("builder"), qa: say("qa") } as typeof inner;
    const seen: { run: number; actor: string; line: string }[] = [];
    const quiet = new Engine({ dir: await freshProject("activity-quiet"), home: `${dir}-quiet-home`, agents });
    const engine = new Engine({ dir, home: `${dir}-home`, agents, onActivity: (run, actor, line) => { seen.push({ run, actor, line }); } });
    const id = (await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo.")).id;
    expect((await engine.advance(id)).stage).toBe("verified");
    expect(seen).toEqual([
      { run: id, actor: "Builder", line: "Says: using the token [redacted] now" },
      { run: id, actor: "QA", line: "Says: using the token [redacted] now" },
    ]);
    const events = (await engine.since(id, {})).events;
    expect(JSON.stringify(events)).not.toContain("using the token");
    // the same run without a listener writes the same events: activity is not part of the log
    const other = (await quiet.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo.")).id;
    await quiet.advance(other);
    expect(events.map((e) => e.title)).toEqual((await quiet.since(other, {})).events.map((e) => e.title));
  });
  test("a listener that throws never breaks the step", async () => {
    const dir = await freshProject("activity-throws");
    const inner = stubAgents();
    const agents = { ...inner, builder: async (i: AgentInput) => { i.onActivity?.("Reading src/greet.ts"); return inner.builder(i); } } as typeof inner;
    const engine = new Engine({ dir, home: `${dir}-home`, agents, onActivity: () => { throw new Error("stream closed"); } });
    const id = (await engine.submit(RINA, "Fix typo in the greeting label", "The greeting label has a typo.")).id;
    expect((await engine.advance(id)).stage).toBe("verified");
  });
});

describe("claude adapter: a call's own listener gets the stream", () => {
  test("with onActivity on the input the call streams, and each block goes to it", async () => {
    const run = newRun({ id: 7, title: "Add a farewell message", text: "Users get a farewell with their name.", requester: "Rina", at: 0 });
    let args: string[] = [];
    const runner: Runner = async (a, _cwd, _ms, onLine) => {
      args = a;
      onLine?.(JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Looking at the greeting first." }, { type: "tool_use", id: "t1", name: "Read", input: { file_path: "/tmp/sample/src/greet.ts" } }] } }));
      return { exit: 0, out: JSON.stringify({ total_cost_usd: 0.1, duration_ms: 1, structured_output: { summary: "" } }), ms: 1 };
    };
    const got: string[] = [];
    await claudeAgents({ runner, model: "m", version: "x" }).builder({ run, dir: "/tmp/sample", runDir: ".aidlc/runs/7/", attempt: 1, findings: [], ci: null, onActivity: (l) => got.push(l) });
    expect(args[args.indexOf("--output-format") + 1]).toBe("stream-json");
    expect(got).toEqual(["Says:\n  Looking at the greeting first.", "Reading src/greet.ts"]);
  });
});

describe("a token cut between two blocks", () => {
  test("the first part is censored from its known start; ordinary words that only resemble one stay", () => {
    for (const s of ["ghp_A1b2", "github_pat_11AB", "sk-ant-a1b2c3", "xoxb-1234", "AKIAIOSF"]) expect(redactActivity(`Says:\n  It starts ${s}`), s).not.toContain(s);
    // One long line (a minified file) never holds the thread; a secret far into it is still censored, and the rest is cut.
    for (const part of ["a", "a.b-c_", "KEY", "secret", "0 1", "eyJ"]) {
      // The fastest of three: a busy computer holds one call up, slow code holds up all of them.
      const took = [1, 2, 3].map(() => { const t = performance.now(); redactActivity(`Says:\n  ${part.repeat(200_000)}`); return performance.now() - t; });
      expect(Math.min(...took), part).toBeLessThan(250);
    }
    const long = redactActivity(`Says:\n  ${"x".repeat(9000)}_API_KEY=hunter2hunter2 ${"y".repeat(30_000)}`);
    expect(long).not.toContain("hunter2");
    expect(long.length).toBeLessThanOrEqual(BLOCK_MAX + 20);
    for (const s of ["ghp_A1b2C3", "eyJhbGciOiJI.eyJzdWIiOiIx.c2lnbmF0dXJl"]) expect(redactActivity(`Says:\n  aaa${s}`), s).not.toContain(s);
    expect(redactActivity("Says:\n  The task-list and the sk-list class")).toContain("task-list and the sk-list class");
  });
});
