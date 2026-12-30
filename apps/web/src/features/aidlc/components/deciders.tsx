"use client";
import { AvatarStack } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";

/**
 * Who decides a waiting step (Alvien, 23 Dec 2026). When the viewer is one of the people who can, it says You first, with
 * how many others could too; their names are only the tooltip and the screen-reader text ("Also: …"), never shown as
 * the ones who must. When the viewer can't, the people who can, as avatars. Nobody: nothing. `narrow` (a board card):
 * the words may wrap and one avatar fewer shows, so nothing passes the card's edge.
 */
export function Deciders({ you, others, narrow = false }: { you: boolean; others: readonly string[]; narrow?: boolean }) {
  const t = useT();
  if (you) {
    const also = others.length ? t("dec.alsoPool", { names: others.join(", ") }) : undefined;
    return (
      <span title={also} className={cn("text-body-sm font-medium text-fg", !narrow && "whitespace-nowrap")}>
        {others.length ? t("ui.list.youAnd", { n: others.length }) : t("ui.list.you")}
        {also && <span className="sr-only">{`. ${also}`}</span>}
      </span>
    );
  }
  if (!others.length) return null;
  return <span title={others.join(", ")}><AvatarStack names={[...others]} seeds={[...others]} size={24} max={narrow ? 2 : 3} /></span>;
}
