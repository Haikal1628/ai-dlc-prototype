import { describe, expect, test } from "bun:test";
import { starterConfig } from "@starterkit/shared/aidlc/new-project";
import { ciCommands } from "../src/ci";

describe("which checks a run gets", () => {
  const accept = ["test/acceptance/run-3.accept.test.ts", "test/acceptance/data.json"];
  test("a project started from an empty repository runs its locked acceptance tests, not only the placeholder", () => {
    const { ci } = starterConfig({ testScript: false, entries: [] });
    expect(ciCommands(ci, accept)).toEqual([["git", "diff", "--check"], ["bun", "test", "./test/acceptance/run-3.accept.test.ts"]]);
    expect(ciCommands(ci, [])).toEqual(ci);
  });
  test("a project with its own checks keeps them as they are", () => {
    expect(ciCommands([["bun", "test"]], accept)).toEqual([["bun", "test"]]);
    expect(ciCommands([["git", "diff", "--check"], ["npm", "test"]], accept)).toHaveLength(2);
  });
});
