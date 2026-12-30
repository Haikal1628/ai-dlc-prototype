/**
 * What an agent is typing right now (Alvien, 23 Dec 2026: a live stream like live coding, never step by step). The CLI's
 * partial messages (`--include-partial-messages`) carry a tool call's input as it is written; a whole call only arrives
 * once its last line is there, minutes later for a long file. Here a file being written becomes blocks of the lines finished since
 * the last one, about one a second, and a thought or a change says that it began.
 *
 * Every block passes the censor on its own (`redactActivity`), so nothing here may give it half a secret: only whole
 * lines leave, each block names its file (a secret-looking file's lines are then hidden), and a private key, the one
 * secret that spans lines, is cut to its first line.
 */
const EVERY_MS = 1000;
/** Lines of one file that show while it is typed; the header with the full count follows when it is done. */
export const TYPED_LINES = 600;
const KEY_BEGIN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/, KEY_END = /-----END [A-Z ]*PRIVATE KEY-----/;

/** The string value of `key` in a JSON object that is still being written: what is there so far, and whether it ended. */
export function partialString(json: string, key: string): { value: string; done: boolean } | null {
  // Inside a string value every quote is escaped, so an unescaped `"key":` is the key itself.
  const at = new RegExp(`(?<!\\\\)"${key}"\\s*:\\s*"`).exec(json);
  if (!at) return null;
  const from = at.index + at[0].length;
  let end = from, done = false;
  while (end < json.length) {
    if (json[end] === '"') { done = true; break; }
    const step = json[end] !== "\\" ? 1 : json[end + 1] === "u" ? 6 : 2;
    if (end + step > json.length) break; // an escape cut in half waits for the rest
    end += step;
  }
  try { return { value: JSON.parse(`"${json.slice(from, end)}"`) as string, done }; } catch { return null; }
}

interface Open { id: string; name: string; json: string; at: number; sent: number; told: boolean; inKey: boolean }

export function typedBlocks(rel: (p: string) => string, clock: () => number) {
  const open = new Map<number, Open>();
  const typed = new Set<string>();

  function lines(o: Open, all: boolean): string[] {
    const file = partialString(o.json, "file_path");
    if (!file?.done) return [];
    const name = rel(file.value);
    if (o.name === "Edit") {
      if (o.told) return [];
      o.told = true;
      return [`Editing ${name}`];
    }
    const text = partialString(o.json, "content");
    const rows = (text?.value ?? "").replace(/\r/g, "").split("\n");
    // The last row is still being typed, unless the file is done; a final newline leaves an empty one either way.
    if (!all || rows.at(-1) === "") rows.pop();
    const upTo = Math.min(rows.length, TYPED_LINES), from = o.sent;
    if (upTo <= from) {
      if (o.told) return [];
      o.told = true;
      return [`Writing ${name}`];
    }
    o.told = true;
    o.sent = upTo;
    typed.add(o.id);
    const out: string[] = [];
    for (const row of rows.slice(from, upTo)) {
      if (!o.inKey) out.push(`+ ${row}`);
      if (KEY_BEGIN.test(row)) o.inKey = true;
      if (o.inKey && KEY_END.test(row)) o.inKey = false;
    }
    return out.length ? [[`Writing ${name}${from ? ` (from line ${from + 1})` : ""}`, ...out].join("\n")] : [];
  }

  return {
    /** Whether a written file's lines already showed while it was typed. */
    typed: (id: unknown) => typeof id === "string" && typed.has(id),
    on(event: unknown): string[] {
      const e = event as { type?: string; index?: number; content_block?: { type?: string; id?: string; name?: string }; delta?: { type?: string; partial_json?: string } } | null;
      if (!e || typeof e.index !== "number") return [];
      if (e.type === "content_block_start") {
        const c = e.content_block;
        if (c?.type === "thinking" || c?.type === "redacted_thinking") return ["Thinking"];
        if (c?.type !== "tool_use") return [];
        if (c.name === "StructuredOutput") return ["Preparing the answer"];
        if (c.name === "Write" || c.name === "Edit") open.set(e.index, { id: String(c.id), name: c.name, json: "", at: clock(), sent: 0, told: false, inKey: false });
        return [];
      }
      const o = open.get(e.index);
      if (!o) return [];
      if (e.type === "content_block_delta" && e.delta?.type === "input_json_delta") {
        o.json += e.delta.partial_json ?? "";
        const now = clock();
        if (now - o.at < EVERY_MS) return [];
        o.at = now;
        return lines(o, false);
      }
      if (e.type === "content_block_stop") {
        open.delete(e.index);
        // A short file that never showed comes whole with its call.
        return o.name === "Write" && o.sent ? lines(o, true) : [];
      }
      return [];
    },
  };
}
