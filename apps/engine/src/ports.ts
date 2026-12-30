import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";

/**
 * Two ports of this computer per project: its test server's and, one above, its live app's. Agents that only saw an example
 * would write the same two into every project, and the second app could then never go live beside the first.
 * One small file per pair, named by its first port and holding the project's id, made in one step: two projects asking at
 * once never get the same pair. The search starts at a place of the project's own, so projects set up on two computers
 * seldom meet when one repository moves to the other. An empty file is a pair nobody gets: another program was on it.
 */
const FIRST = 12_000, PAIRS = 4_000;

/** Where the pairs are kept (one folder for every project of this computer), and whose are asked for. */
export interface PortsFolder { dir: string; project: string }
export interface OwnPorts { staging: number; production: number }

/** The project's pair, a new one when it has none yet. `taken`: another program uses the one it has, so it gets the next. */
export function ownPorts({ dir, project }: PortsFolder, taken = false): OwnPorts {
  mkdirSync(dir, { recursive: true });
  const held = new Map(readdirSync(dir).filter((f) => /^\d+$/.test(f)).map((f) => [Number(f), readFileSync(path.join(dir, f), "utf8")]));
  const mine = [...held].find(([, holder]) => holder === project)?.[0];
  if (mine !== undefined && !taken) return { staging: mine, production: mine + 1 };
  if (mine !== undefined) writeFileSync(path.join(dir, String(mine)), "");
  const start = createHash("sha256").update(project).digest().readUInt32BE(0);
  for (let i = 0; i < PAIRS; i++) {
    const port = FIRST + ((start + i) % PAIRS) * 2;
    if (held.has(port)) continue;
    try {
      writeFileSync(path.join(dir, String(port)), project, { flag: "wx" });
      return { staging: port, production: port + 1 };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  throw new Error("No two ports are left on this computer for this project's app.");
}
/** The project a port is kept for, or null. */
export function portHolder(dir: string, port: number): string | null {
  try { return readFileSync(path.join(dir, String(port - (port % 2))), "utf8") || null; } catch { return null; }
}

/** Whether a program answers on this port of this computer: false when it refuses, null when nothing tells (no reply in 4 s, another error). */
export function answersOn(port: number, host = "127.0.0.1"): Promise<boolean | null> {
  return new Promise((resolve) => {
    const c = connect({ host, port });
    const done = (says: boolean | null) => { c.destroy(); resolve(says); };
    c.setTimeout(4000, () => done(null));
    c.once("connect", () => done(true));
    c.once("error", (e: NodeJS.ErrnoException) => done(e.code === "ECONNREFUSED" ? false : null));
  });
}
/** Refused is free; anything else counts as taken (Windows takes about 2 s to refuse). */
export const portAnswers = async (port: number): Promise<boolean> => (await answersOn(port)) !== false;
/**
 * The project's pair as it can use it now. One that another program answers on is given up for the next; `used` says which
 * ports the project's settings on main name already, since on those its own app answers. Where nothing tells (a firewall that
 * swallows the question), the pair stays: every other pair would say the same, after seconds each, until none is left.
 */
export async function freePorts(o: PortsFolder, used: (port: number) => boolean, answers: (port: number) => Promise<boolean | null> = answersOn): Promise<OwnPorts> {
  for (let own = ownPorts(o); ; own = ownPorts(o, true)) {
    const both = [own.staging, own.production];
    if (both.some(used) || !(await Promise.all(both.map((port) => answers(port)))).includes(true)) return own;
  }
}
