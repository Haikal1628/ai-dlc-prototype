import type { ProjectRole } from "@starterkit/shared/aidlc/members";
import type { T } from "./i18n";

/**
 * W3 help (PRD §12 "Bantuan muncul saat relevan"): the glossary (G1, G2, Verified PR, verdict, diparkir, in the PRD's
 * order), each verdict's meaning and what follows (PRD §5), a tip the first time a person meets a gate, a question, a
 * parked run or a verdict, and the empty "Needs action" per role. No forced tour. Terms in their glossary form (i18n/glossary.ts).
 */
export const HELP_TERMS = ["g1", "g2", "verifiedPr", "verdict", "parked"] as const;
export const VERDICTS = ["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"] as const;
export type Verdict = (typeof VERDICTS)[number];
export const TIPS = ["g1", "g2", "question", "parked", "verdict.PASS", "verdict.FAIL", "verdict.INCONCLUSIVE", "verdict.BLOCKED"] as const;
export type Tip = (typeof TIPS)[number];

const people = (t: T) => ({ owner: t.actor("Owner"), approver: t.actor("Approver"), admin: t.actor("Admin") });

export function helpGlossary(t: T): { key: (typeof HELP_TERMS)[number]; term: string; definition: string }[] {
  const p = people(t);
  return [
    { key: "g1", term: t("help.term.g1"), definition: t("help.def.g1", p) },
    { key: "g2", term: t("help.term.g2"), definition: t("help.def.g2") },
    { key: "verifiedPr", term: t("help.term.verifiedPr"), definition: t("help.def.verifiedPr") },
    { key: "verdict", term: t("help.term.verdict"), definition: t("help.def.verdict") },
    { key: "parked", term: t("help.term.parked"), definition: t("help.def.parked") },
  ];
}

export const verdictHelp = (t: T, v: Verdict) => ({ means: t(`help.verdict.${v}.means`), next: t(`help.verdict.${v}.next`) });

export function tipFor(t: T, tip: Tip): { title: string; text: string } {
  const p = people(t);
  switch (tip) {
    case "g1": return { title: t("tip.g1.title"), text: t("tip.g1.text") };
    case "g2": return { title: t("tip.g2.title"), text: t("tip.g2.text", p) };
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
