import type { ProjectRole } from "@starterkit/shared/aidlc/members";
import type { T } from "./i18n";

/**
 * W3 help (PRD §12 "Bantuan muncul saat relevan"): each verdict's meaning and what follows (PRD §5), the store of which
 * tips a person dismissed, and the empty "Needs your decision". No forced tour. The old glossary and tip texts never
 * showed and are gone (Q48, PRD 1140); Help v2 (help-v2.ts) holds the words.
 */
export const VERDICTS = ["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"] as const;
export type Verdict = (typeof VERDICTS)[number];
export const TIPS = ["g1", "g2", "question", "parked"] as const;
export type Tip = (typeof TIPS)[number];

export const verdictHelp = (t: T, v: Verdict) => ({ means: t(`help.verdict.${v}.means`), next: t(`help.verdict.${v}.next`) });

/** The first-time tip on a decision (U15, Q24, mockup bantuan.png 1): its question and two sentences. */
export function tipFor(t: T, tip: Tip): { title: string; text: string } {
  return { title: t(`ui.run.tip.${tip}.title`), text: t(`ui.run.tip.${tip}.text`) };
}

type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };
/**
 * Which tips this person has dismissed, kept in this browser: a tip shows until dismissed, then never again. A store that is
 * missing or refuses keeps the dismissal for this page only, so the tip still goes away when asked.
 */
export function createTipStore(store: Storage | null) {
  const key = (tip: Tip) => `aidlc.tip.${tip}`;
  const here = new Set<Tip>();
  return {
    shouldShow(tip: Tip): boolean {
      if (here.has(tip)) return false;
      try { return store?.getItem(key(tip)) !== "1"; } catch { return true; }
    },
    dismiss(tip: Tip) {
      here.add(tip);
      try { store?.setItem(key(tip), "1"); } catch { /* kept for this page only */ }
    },
  };
}

const DECIDES = ["Owner", "Member", "Admin"] as const satisfies readonly ProjectRole[];
/** Home's empty "Needs your decision" (Q48, tampilan-kosong.html): one sentence for whoever decides; without a project or a role, why nothing comes. */
export function emptyNeedsAction(t: T, roles: readonly ProjectRole[], inProject = true): string {
  return t(!inProject ? "empty.noProject" : DECIDES.some((r) => roles.includes(r)) ? "empty.decides" : "empty.noRole");
}
