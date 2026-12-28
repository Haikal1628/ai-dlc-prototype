import { log } from "../../kernel/log";

/**
 * Calls `look` every `everyMs` until it says yes, then `found`, once; or until the returned function ends it, after which
 * `found` is never called. One look at a time; one that fails is taken again.
 */
export function watchFor(look: () => Promise<boolean>, found: () => void, everyMs: number): () => void {
  let looking = false, over = false, told = false;
  const end = () => { over = true; clearInterval(timer); };
  const timer = setInterval(() => {
    if (looking) return;
    looking = true;
    look().then((yes) => { if (yes && !over) { end(); found(); } }, (e: unknown) => {
      if (!told) log.warn({ error: e instanceof Error ? e.name : "unknown" }, "aidlc: could not look whether a step was stopped");
      told = true;
    }).finally(() => { looking = false; });
  }, everyMs);
  return end;
}
