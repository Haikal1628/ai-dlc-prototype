/**
 * Fixed English sentences with their values in braces, read back to their key: the API writes the filled sentence, a
 * screen finds its key and values again and says it in the page's language. Pure, no zod (client code imports it).
 */
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A value's own pattern where it has one (a commit is hex, a count is digits), so a sentence never reads back as another. */
const SHAPE: Record<string, string> = { sha: "[0-9a-f]{7,40}", n: "\\d+" };

export function templates<K extends string>(table: Readonly<Record<K, string>>) {
  const matchers = (Object.entries(table) as [K, string][]).map(([key, text]) => {
    const names: string[] = [];
    const source = text.split(/(\{\w+\})/).map((part) => {
      const m = /^\{(\w+)\}$/.exec(part);
      if (!m) return escape(part);
      names.push(m[1]!);
      return `(${SHAPE[m[1]!] ?? ".+?"})`;
    }).join("");
    return { key, names, re: new RegExp(`^${source}$`) };
  });
  return {
    text: (key: K, vars: Record<string, string> = {}): string => table[key].replace(/\{(\w+)\}/g, (_, v: string) => vars[v] ?? ""),
    /** The key and values of a sentence, or null for any other text (then it is shown as written). */
    of: (text: string): { key: K; vars: Record<string, string> } | null => {
      for (const m of matchers) {
        const hit = m.re.exec(text);
        if (hit) return { key: m.key, vars: Object.fromEntries(m.names.map((n, i) => [n, hit[i + 1]!])) };
      }
      return null;
    },
  };
}

/**
 * The same idea for a text of several sentences: finds the one that starts at `pos` (its first letter in either case, as
 * after a comma) and where it ends. `check(s)` in a template reads one or many; the two agents' names older logs used are
 * read as today's. `shapes`: a value's own pattern; without one a value never runs into the next sentence.
 */
export function sentences<K extends string>(table: Readonly<Record<K, string>>, shapes: Readonly<Record<string, string>> = {}) {
  const words: Record<string, string> = { ...SHAPE, ...shapes };
  const matchers = (Object.entries(table) as [K, string][]).map(([key, text]) => {
    const names: string[] = [];
    const source = text.split(/(\{\w+\})/).map((part, i) => {
      const m = /^\{(\w+)\}$/.exec(part);
      if (m) { names.push(m[1]!); return `(${words[m[1]!] ?? "(?:(?![.!?] [A-Z])[^\\n])+?"})`; }
      const literal = escape(part).replaceAll("\\(s\\)", "s?").replaceAll("Software Engineer", "(?:Software Engineer|Builder)").replaceAll("System Analyst", "(?:System Analyst|Planner)");
      return i === 0 ? literal.replace(/^[A-Z]/, (c) => `[${c}${c.toLowerCase()}]`) : literal;
    }).join("");
    return { key, names, re: new RegExp(`${source}(?=\\s|$)`, "y") };
  });
  return (text: string, pos = 0): { key: K; vars: Record<string, string>; end: number } | null => {
    for (const m of matchers) {
      m.re.lastIndex = pos;
      const hit = m.re.exec(text);
      if (hit) return { key: m.key, vars: Object.fromEntries(m.names.map((n, i) => [n, hit[i + 1]!])), end: m.re.lastIndex };
    }
    return null;
  };
}
