import { describe, expect, test } from "bun:test";
import { starterConfig } from "@starterkit/shared/aidlc/new-project";
import { ciPlan, failedTests } from "../src/ci";

const ciCommands = (...a: Parameters<typeof ciPlan>) => ciPlan(...a).commands;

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
  test("the Software Engineer's own tests run too, after the locked ones; no end-to-end test of a browser, no fixture", () => {
    const { ci } = starterConfig({ testScript: false, entries: [] });
    const tracked = [...accept, "src/cart.ts", "src/cart.test.ts", "test/total_test.js", "e2e/shop.spec.ts", "test/fixtures/broken.test.ts"];
    expect(ciCommands(ci, accept, tracked)).toEqual([...ciCommands(ci, accept), ["bun", "test", "./src/cart.test.ts", "./test/total_test.js"]]);
    expect(ciCommands(ci, [], tracked.slice(2))).toEqual([...ci, ["bun", "test", "./src/cart.test.ts", "./test/total_test.js"]]);
  });
  test("a project's own `bun test` that names some files only gets the others beside it; one that runs all, or another tool, nothing", () => {
    const tracked = [...accept, "src/cart.test.ts"];
    expect(ciCommands([["bun", "test", "./test/acceptance"]], accept, tracked)).toEqual([["bun", "test", "./test/acceptance"], ["bun", "test", "./src/cart.test.ts"]]);
    for (const own of [[["bun", "test"]], [["bun", "test", "--bail"]], [["npm", "test"]]]) expect(ciCommands(own, accept, tracked)).toEqual(own);
  });
  test("too many files for one Windows command: the whole suite", () => {
    const { ci } = starterConfig({ testScript: false, entries: [] });
    expect(ciCommands(ci, accept, Array.from({ length: 900 }, (_, n) => `src/some/folder/part-${n}.test.ts`))).toEqual([...ci, ["bun", "test"]]);
  });
  test("a flag's value is no file: the whole suite stays one command, and a partial one keeps its flags", () => {
    const tracked = [...accept, "src/cart.test.ts"];
    for (const own of [["bun", "test", "--timeout", "30000"], ["bun", "test", "--preload", "./setup.ts"], ["bun", "test", "--timeout=30000"]]) expect(ciPlan([own], accept, tracked)).toEqual({ commands: [own], extra: null, unsure: false });
    const some = ["bun", "test", "--timeout", "30000", "test/acceptance"];
    expect(ciCommands([some], accept, tracked)).toEqual([some, ["bun", "test", "--timeout", "30000", "./src/cart.test.ts"]]);
  });
  test("beside another test tool nothing is added, and it is not certain that the tests ran", () => {
    const own = [["bun", "test", "test/acceptance"], ["bunx", "vitest", "run"]];
    expect(ciPlan(own, accept, [...accept, "src/cart.test.ts"])).toEqual({ commands: own, extra: null, unsure: true });
    expect(ciPlan([["npm", "test"]], accept, [], { test: "jest && eslint ." }).unsure).toBe(true);
  });
  test("a script that is one plain `bun test` counts as that command", () => {
    const tracked = [...accept, "src/cart.test.ts"], scripts = { test: "bun test test/acceptance", all: "bun test" };
    for (const c of [["bun", "run", "test"], ["npm", "test"]]) expect(ciCommands([c], accept, tracked, scripts)).toEqual([c, ["bun", "test", "./src/cart.test.ts"]]);
    expect(ciPlan([["bun", "run", "all"]], accept, tracked, scripts)).toEqual({ commands: [["bun", "run", "all"]], extra: null, unsure: false });
  });
  test("which tests failed, by file; a file that does not load is no single test", () => {
    const out = "bun test v1\n\nsrc\\a.test.ts:\nerror: x\n(fail) adds up [0.50ms]\n(pass) other\n\nsrc/b.test.ts:\n(fail) group > adds up\n\n 1 pass\n 2 fail\n";
    expect(failedTests(out)).toEqual(["src/a.test.ts: adds up", "src/b.test.ts: group > adds up"]);
    expect(failedTests(`${out} 1 error\n`)).toBeNull();
    expect(failedTests("all good")).toBeNull();
  });
});
