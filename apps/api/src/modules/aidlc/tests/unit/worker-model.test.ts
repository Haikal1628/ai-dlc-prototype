import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

const WORKER = readFileSync(path.join(import.meta.dir, "..", "..", "worker.ts"), "utf8");

describe("the live worker's model", () => {
  it("passes the one shared AGENT_MODEL to the agents, never a model typed here", () => {
    expect(WORKER).toMatch(/import \{[^}]*\bAGENT_MODEL\b[^}]*\} from "@starterkit\/shared\/aidlc\/model"/);
    expect(WORKER).toMatch(/model: AGENT_MODEL\b/);
    expect(WORKER).not.toMatch(/model: ["'`]/);
    expect(WORKER).not.toMatch(/["'`](sonnet|opus|haiku|fable)["'`]/i);
  });
});
