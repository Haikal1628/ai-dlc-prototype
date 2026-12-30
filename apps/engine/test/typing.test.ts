import { describe, expect, test } from "bun:test";
import { redactActivity } from "../src/activity";
import { agentWatcher } from "../src/claude";
import { partialString } from "../src/typing";

const dir = "D:/w";
const ev = (event: object) => JSON.stringify({ type: "stream_event", event });
const start = (name: string, id = "t1") => ev({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id, name, input: {} } });
const delta = (partial_json: string) => ev({ type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json } });
const stop = ev({ type: "content_block_stop", index: 1 });
const whole = (name: string, input: object, id = "t1") => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } });

/** Types `json` in pieces of `n` characters, `ms` apart. */
function type(json: string, n: number, ms: number, name = "Write") {
  let at = 0;
  const see = agentWatcher(dir, undefined, () => at);
  const out = see(start(name));
  for (let i = 0; i < json.length; i += n) { at += ms; out.push(...see(delta(json.slice(i, i + n)))); }
  out.push(...see(stop));
  return { out, see };
}

describe("a file shows while it is typed", () => {
  const content = Array.from({ length: 40 }, (_, i) => `line ${i + 1} "quoted" é`).join("\n") + "\n";
  const input = { file_path: `${dir}/src/a.html`, content };
  test("every finished line once, in order, in more than one block; then only the header with the count", () => {
    const { out, see } = type(JSON.stringify(input), 37, 400);
    expect(out.length).toBeGreaterThan(3);
    expect(out[0]!.startsWith("Writing src/a.html")).toBe(true);
    expect(out.flatMap((b) => b.split("\n").slice(1))).toEqual(content.trimEnd().split("\n").map((l) => `+ ${l}`));
    expect(see(whole("Write", input))).toEqual(["Writing src/a.html (40 lines)"]);
  });
  test("a file typed within a second comes once, whole", () => {
    const small = { file_path: `${dir}/src/b.ts`, content: "one\ntwo\n" };
    const { out, see } = type(JSON.stringify(small), 10, 1);
    expect(out).toEqual([]);
    expect(see(whole("Write", small))).toEqual(["Writing src/b.ts (2 lines)\n+ one\n+ two"]);
  });
  test("thinking and handing in say that they began", () => {
    const see = agentWatcher(dir);
    expect(see(ev({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } }))).toEqual(["Thinking"]);
    expect(see(start("StructuredOutput"))).toEqual(["Preparing the answer"]);
    expect(see(ev({ type: "message_start", message: {} }))).toEqual([]);
  });
});

describe("the censor still holds on every block of a typed file", () => {
  const shown = (file: string, content: string, n: number) => type(JSON.stringify({ file_path: `${dir}/${file}`, content }), n, 1100).out.map(redactActivity).join("\n");
  test("a private key over many blocks shows none of its lines, and what follows it does show", () => {
    const body = Array.from({ length: 12 }, (_, i) => `MIIfict${i}ionalKeyLine${i}`);
    const out = shown("src/x.ts", ["before", "-----BEGIN PRIVATE KEY-----", ...body, "-----END PRIVATE KEY-----", "after", "end"].join("\n"), 9);
    for (const l of body) expect(out).not.toContain(l);
    expect(out).toContain("+ before");
    expect(out).toContain("+ after");
  });
  test("a token typed in small pieces never leaves half of it", () => {
    const token = `ghp_${"a1B2".repeat(9)}`;
    const out = shown("src/x.ts", `one\nconst k = "${token}";\nlast\n`, 3);
    expect(out).not.toContain("a1B2a1B2");
    expect(out).toContain("+ last");
  });
  test("a secret-looking file shows its name only", () => {
    const out = shown(".env", Array.from({ length: 20 }, (_, i) => `PLAIN_${i}=visible${i}`).join("\n"), 20);
    expect(out).toContain("Writing .env");
    expect(out).not.toContain("visible");
  });
});

test("partialString waits for an escape cut in half and is not fooled by a key inside the text", () => {
  expect(partialString('{"content":"a\\', "content")).toEqual({ value: "a", done: false });
  expect(partialString('{"content":"a\\u00', "content")).toEqual({ value: "a", done: false });
  expect(partialString('{"content":"x \\"file_path\\": \\"no\\"","file_path":"yes"}', "file_path")).toEqual({ value: "yes", done: true });
});
