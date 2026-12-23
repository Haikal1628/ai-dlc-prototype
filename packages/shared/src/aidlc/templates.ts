/**
 * Fixed English sentences with their values in braces, read back to their key: the API writes the filled sentence, a
 * screen finds its key and values again and says it in the page's language. Pure, no zod (client code imports it).
 */
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function templates<K extends string>(table: Readonly<Record<K, string>>) {
  const matchers = (Object.entries(table) as [K, string][]).map(([key, text]) => {
    const names: string[] = [];
    const source = text.split(/(\{\w+\})/).map((part) => {
      const m = /^\{(\w+)\}$/.exec(part);
      if (!m) return escape(part);
      names.push(m[1]!);
      return "(.+?)";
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
