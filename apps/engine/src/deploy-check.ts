import { networkInterfaces } from "node:os";
import { deployOf, healthPassed, previewOf } from "@starterkit/shared/aidlc/deploy";
import type { CiCommand } from "./ci";
import { answers, deployAt, isLoopback, readPreviewSlot, serveRun, stopRunPreview, type Served } from "./deploy";
import { namesPort } from "./deploy-guide";
import { answersOn, freePorts, portHolder, type PortsFolder } from "./ports";

/**
 * New deploy settings are tried before QA and a person read them (kontrak G3 section 9). They count only from the next
 * request on, so without this the first to find that the app does not start this way would be somebody else's request, long
 * after the approval. After green CI, and only when this change writes them: the format, then the test server's command from
 * a clean checkout, as the engine will start it, on a free port. The command is an agent's code and runs like CI's, which is
 * that too: with no keys and an empty home folder. A live app's own command, its keys and a rollback are not run here.
 */
export const DEPLOY_COMMAND = "deploy check";
export interface DeployTried {
  command: CiCommand;
  /** Why it could not be tried here: that says nothing about the change. */
  broken?: string;
}
/** Why a run stops then: the Software Engineer could not repair that. */
export const deployStopped = (why: string) =>
  `The deploy settings could not be tried on this computer. The check said: "${why.replace(/\s+/g, " ").replaceAll('"', "'").trim()}". That is no fault of the change: once the check runs, resume the run.`;

/** This computer's addresses on its networks. A server that listens only where HOST says does not answer there. */
const onNetworks = () => Object.values(networkInterfaces()).flat().flatMap((a) => (a && a.family === "IPv4" && !a.internal ? [a.address] : []));
const LAST = 1_500;

export async function checkDeploy(o: {
  repo: string; base: string; head: string; id: number; home: string; ports: PortsFolder; pollMs: number; signal?: AbortSignal; networks?: string[];
}): Promise<DeployTried | null> {
  const [was, now] = await Promise.all([deployAt(o.repo, o.base), deployAt(o.repo, o.head)]);
  const before = was && "raw" in was ? was.raw : undefined, raw = now && "raw" in now ? now.raw : undefined;
  if (!now || ("raw" in now && (raw === undefined || Bun.deepEquals(before, raw, true)))) return null;
  const t0 = performance.now(), said: string[] = [], notes: string[] = [], problems = new Set<string>(), tried: string[] = [];
  const done = (broken?: string): DeployTried => ({
    command: {
      command: [DEPLOY_COMMAND, ...(tried.length ? [`(${tried.join(", ")})`] : [])].join(" "), exit: broken !== undefined ? 3 : problems.size ? 1 : 0, ms: Math.max(1, Math.round(performance.now() - t0)),
      // Problems last: the log keeps the end of a long text.
      tail: [...said, ...notes.map((n) => `NOTE ${n}`), ...[...problems].map((p) => `PROBLEM ${p}`), ...(broken !== undefined ? [`The deploy settings could not be tried: ${broken}`] : [])].join("\n"),
    }, ...(broken !== undefined ? { broken } : {}),
  });
  const all = "raw" in now ? deployOf(raw) : now, each = previewOf(raw);
  for (const x of [all, each]) if (x?.ok === false) problems.add(`${x.problem}.`);
  if (problems.size) return done();
  const deploy = all?.ok ? all.deploy : null, preview = each?.ok ? each.preview : null, had = namesPort(before);

  // Its addresses here: ports nobody else on this computer has. On one that main names already, its own app answers.
  for (const [what, url] of deploy ? [["test server", deploy.staging.health], ["live app", deploy.production.health]] as const : []) {
    const port = Number(new URL(url).port || 80), holder = portHolder(o.ports.dir, port), other = holder !== null && holder !== o.ports.project;
    if (!isLoopback(url) || had(port) || (!other && (await answersOn(port)) !== true)) continue;
    const own = await freePorts(o.ports, had);
    problems.add(`Port ${port} for the ${what} is ${other ? "another project's" : "in use by another program"} on this computer. This project's own ports are ${own.staging} for the test server and ${own.production} for the live app.`);
  }
  if (problems.size) return done();

  // Each different way the settings start the app; most have one.
  const timeoutSec = deploy?.healthTimeoutSec ?? (each?.ok ? each.healthTimeoutSec : 60), live = deploy && isLoopback(deploy.production.health) ? deploy.production : null;
  const ways = [...(deploy ? [{ command: deploy.staging.command, health: new URL(deploy.staging.health).pathname }] : []), ...(preview ? [{ command: preview.command, health: preview.health }] : [])];
  for (const way of ways.filter((w, n) => ways.findIndex((x) => Bun.deepEquals(x, w)) === n)) {
    if (o.signal?.aborted) return done();
    const line = way.command.join(" ");
    if (!tried.includes(line)) tried.push(line);
    // A server that an earlier try left (a crash) stops first: a run has one at a time.
    if (!(await stopRunPreview(o.repo, o.home, o.id))) return done(`an earlier server of this run (process ${readPreviewSlot(o.home, o.id)?.pid}) did not stop`);
    let app: Served;
    try {
      app = await serveRun({ repo: o.repo, home: o.home, id: o.id, sha: o.head, ...way, timeoutSec, pollMs: o.pollMs, env: { AIDLC_DEPLOY_SHA: o.head }, signal: o.signal });
      const status = (at: string) => answers(new URL(at, app.url).href, o.signal);
      if (app.taken) return done("another program took its port just as it started");
      if (app.healthy) {
        said.push(`"${line}" started the app from a clean checkout, and ${way.health} answered.`);
        const first = way.health === "/" ? 200 : await status("/");
        if (first === null || first >= 400) notes.push(`The first page (/) ${first === null ? "did not answer" : `answered ${first}`}: people open the app there.`);
        const at = live && Bun.deepEquals(live.command, way.command) ? new URL(live.health).pathname : way.health;
        if (at !== way.health && !healthPassed(await status(at))) problems.add(`The live app's health address, ${at}, did not answer with 200.`);
        const port = Number(new URL(app.url).port);
        if ((await Promise.all((o.networks ?? onNetworks()).map((a) => answersOn(port, a)))).includes(true)) {
          problems.add("The app also answers on this computer's network address, so everybody on the same network can open it. Let it listen on the address in HOST only.");
        }
      } else {
        if (app.run.tail) said.push(`The last lines of "${line}":\n${app.run.tail.slice(-LAST)}`);
        problems.add(`"${line}" did not start the app from a clean checkout. ${app.why ?? `${way.health} ${app.status === null ? "did not answer" : `answered ${app.status}, not 200,`} within ${timeoutSec} seconds. The app has to listen on the port in PORT and the address in HOST.`}`);
      }
    } catch (e) {
      await stopRunPreview(o.repo, o.home, o.id).catch(() => false);
      return done((e as Error).message);
    }
    if (!(await stopRunPreview(o.repo, o.home, o.id))) notes.push(`Its process ${readPreviewSlot(o.home, o.id)?.pid} did not stop: stop it by hand.`);
    if (problems.size) return done();
  }
  if (deploy) {
    const { command, secrets } = deploy.production;
    if (!Bun.deepEquals(command, deploy.staging.command)) notes.push(`The live app starts with another command, "${command.join(" ")}". It runs for the first time when a person releases a version.`);
    if (secrets.length) notes.push(`Only the live app gets ${secrets.join(", ")}. A person fills in the value${secrets.length > 1 ? "s" : ""} before the first release.`);
    if (deploy.rollback) notes.push("The rollback command was not run.");
  }
  return done();
}
