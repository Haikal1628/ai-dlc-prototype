/**
 * Two projects made from one repository name the same addresses in their deploy settings, so only one of them could be live
 * (PRD 19.6 R-4). A project can run on ports of its own instead: which port stands for which is kept beside its history in
 * `.git`, never in a file of the code, so it is not sent to the repository both came from, where the other project would
 * take it over. Pure: the engine and the API read and write the file.
 */
export const OWN_PORTS_FILE = "aidlc-ports.json";
/** A port the settings name → the project's own port on this computer. */
export type PortMoves = Record<string, number>;

/** What the project's page tells until somebody answers: whose port it is, what the settings name, and the pair offered. */
export interface PortClash {
  port: number;
  project: { id: string; name: string };
  named: { staging: number; production: number | null };
  own: { staging: number; production: number };
}

const isPort = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x > 0 && x < 65_536;
/** The moves as the file holds them; none when it holds anything else. */
export function portMoves(x: unknown): PortMoves {
  if (!x || typeof x !== "object" || Array.isArray(x)) return {};
  const all = Object.entries(x);
  return all.every(([from, to]) => isPort(Number(from)) && isPort(to)) ? Object.fromEntries(all) as PortMoves : {};
}
export const movesOf = (c: Pick<PortClash, "named" | "own">): PortMoves => ({
  [c.named.staging]: c.own.staging, ...(c.named.production === null ? {} : { [c.named.production]: c.own.production }),
});

/** A `deploy` value with the project's own ports in its addresses and commands; everything else as it is. */
export function withOwnPorts<T>(raw: T, moves: PortMoves): T {
  const from = Object.keys(moves);
  if (!from.length) return raw;
  // A whole number standing alone: ":13707/", "--port=13707" and "13707", never a part of a longer number or a name.
  const re = new RegExp(`(?<![\\w.])(${from.join("|")})(?![\\w.])`, "g");
  const walk = (x: unknown): unknown => typeof x === "string" ? x.replace(re, (p) => String(moves[p]))
    : Array.isArray(x) ? x.map(walk)
    : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)])) : x;
  return walk(raw) as T;
}
