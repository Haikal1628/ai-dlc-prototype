import type { ProjectRole } from "@starterkit/shared/aidlc/members";
import type { T } from "./i18n";

/**
 * W3 help (PRD §12 "Bantuan muncul saat relevan"): each verdict's meaning and what follows (PRD §5), the store of which
 * tips a person dismissed, and the empty "Needs action" per role. No forced tour. The old glossary and tip texts never
 * showed and are gone (Q48, PRD 1140); Help v2 (help-v2.ts) holds the words.
 */
export const VERDICTS = ["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"] as const;
export type Verdict = (typeof VERDICTS)[number];
export const TIPS = ["g1", "g2", "question", "parked", "verdict.PASS", "verdict.FAIL", "verdict.INCONCLUSIVE", "verdict.BLOCKED"] as const;
export type Tip = (typeof TIPS)[number];

const people = (t: T) => ({ owner: t.actor("Owner"), approver: t.actor("Approver"), admin: t.actor("Admin") });

export const verdictHelp = (t: T, v: Verdict) => ({ means: t(`help.verdict.${v}.means`), next: t(`help.verdict.${v}.next`) });

export function tipFor(t: T, tip: Tip): { title: string; text: string } {
  switch (tip) {
    case "g1": return { title: t("tip.g1.title"), text: t("tip.g1.text") };
    case "g2": return { title: t("tip.g2.title"), text: t("tip.g2.text") };
    case "question": return { title: t("tip.question.title"), text: t("tip.question.text") };
    case "parked": return { title: t("tip.parked.title"), text: t("tip.parked.text") };
    default: {
      const v = tip.slice("verdict.".length) as Verdict, h = verdictHelp(t, v);
      return { title: t("tip.verdict.title", { verdict: v }), text: `${h.means} ${h.next}` };
    }
  }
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

const ROLE_ORDER = ["Owner", "Member", "Admin"] as const satisfies readonly ProjectRole[];
/** The empty "Needs action": the next step for each role the person holds, in PRD order (Q17); no role only follows. */
export function emptyNeedsAction(t: T, roles: readonly ProjectRole[], inProject = true): string[] {
  if (!inProject) return [t("empty.noProject")];
  const p = people(t);
  const held = ROLE_ORDER.filter((r) => roles.includes(r));
  return held.length ? held.map((r) => t(`empty.${r}`, p)) : [t("empty.noRole")];
}
