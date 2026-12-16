"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { emptyWorld, parseWorld, PATHS, tick, type Outcome, type World } from "./model";

/**
 * Every request sent from this browser, kept in this browser only (localStorage): no API, no database, no sign-in.
 * Once a second the clock (tick in model.ts) finishes the agent steps whose time has come, so a request moves on its
 * own, also while the tab was closed. An action returns an Outcome; the store saves it, shows its confirmation on the
 * screen it opens and drops it on the next navigation. Another tab sees the same world (storage event).
 *
 * The world is an external store read with useSyncExternalStore: the server and the first client render use the
 * empty world, then React switches to the stored one without a hydration mismatch.
 */
const KEY = "aidlc-world-v2";
const SERVER = emptyWorld();

let cache: World | undefined;
const listeners = new Set<() => void>();

function read(): World {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    cache = (raw ? parseWorld(JSON.parse(raw)) : null) ?? SERVER;
  } catch {
    cache = SERVER; // storage off (private mode, blocked): the session runs without saving
  }
  return cache;
}
function write(next: World) {
  cache = next;
  try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* see read() */ }
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { cache = undefined; l(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(l); window.removeEventListener("storage", onStorage); };
}
const noop = () => () => {};

/** true once the page runs in the browser (false on the server and during hydration). */
export const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

// One shared second-hand: screens that show time left or "x seconds ago" re-render with it.
let now = 0;
const clockListeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
function subscribeClock(l: () => void) {
  clockListeners.add(l);
  if (!timer) timer = setInterval(() => { now = Date.now(); clockListeners.forEach((c) => c()); }, 1000);
  return () => { clockListeners.delete(l); if (!clockListeners.size && timer) { clearInterval(timer); timer = undefined; } };
}
/** The current time, updated each second; 0 on the server. */
export const useNow = () => useSyncExternalStore(subscribeClock, () => now || (now = Date.now()), () => 0);

interface Flash { text: string; path: string; bad: boolean }
interface Store {
  w: World;
  /** false until the stored world has been read, so a returning visitor's screen is not judged from the empty one. */
  ready: boolean;
  flash: Flash | null;
  apply: (o: Outcome | null) => void;
  save: (w: World) => void;
  reset: () => void;
}
const Ctx = createContext<Store | null>(null);

export function AidlcProvider({ children }: { children: React.ReactNode }) {
  const w = useSyncExternalStore(subscribe, read, () => SERVER);
  const ready = useHydrated();
  const router = useRouter();
  const pathname = usePathname();
  const [flash, setFlash] = useState<Flash | null>(null);
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (flash && flash.path !== pathname) setFlash(null);
  }

  // The clock: agent steps finish on their own. Writes only when something finished.
  useEffect(() => {
    const step = () => { const cur = read(), next = tick(cur, Date.now()); if (next !== cur) write(next); };
    step();
    const id = setInterval(step, 1000);
    return () => clearInterval(id);
  }, []);

  const apply = useCallback((o: Outcome | null) => {
    if (!o) return;
    write(o.world);
    setFlash({ text: o.flash, path: o.go, bad: o.bad === true });
    if (o.go !== pathname) router.push(o.go);
    window.scrollTo({ top: 0 });
  }, [pathname, router]);
  const save = useCallback((next: World) => write(next), []);
  const reset = useCallback(() => {
    write({ ...emptyWorld(), viewer: read().viewer });
    setFlash({ text: "Semua request di browser ini dihapus · mulai dari request baru", path: PATHS.overview, bad: false });
    router.push(PATHS.overview);
  }, [router]);

  const value = useMemo(() => ({ w, ready, flash, apply, save, reset }), [w, ready, flash, apply, save, reset]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAidlc(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAidlc outside AidlcProvider");
  return v;
}
