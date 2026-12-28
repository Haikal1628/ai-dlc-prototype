import { CardSurface } from "@starterkit/ui/ds/card-surface";
import Link from "next/link";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { NotFoundIcon } from "@starterkit/ui/ui/icons";

/**
 * "Page not found" with the way back. `app/not-found.tsx` centers it on the app background (an address that matches
 * no page); `app/(main)/not-found.tsx` shows it inside the shell (a page the role can't open). No client code beyond
 * Button, so it adds nothing to a route's first load. `words`: the page's, when it isn't the starter kit's English
 * (`notFoundWords`, features/aidlc/not-found.ts).
 */
export const NOT_FOUND_EN = {
  title: "Page not found", text: "The address doesn't match a page, or you don't have access to it. Check the link, or go to the dashboard.", back: "Go to dashboard",
};
export function NotFoundCard({ words = NOT_FOUND_EN }: { words?: typeof NOT_FOUND_EN }) {
  return (
    <CardSurface className="animate-enter w-full max-w-100" bodyClassName="grid justify-items-center gap-2 p-8 text-center">
      <span className="mb-1 grid size-10 place-items-center rounded-full bg-tray text-fg-3"><Icon icon={NotFoundIcon} className="size-5" /></span>
      <h1 className="text-title-3 text-fg">{words.title}</h1>
      <p className="max-w-[40ch] text-body-sm text-fg-3">{words.text}</p>
      <Button variant="secondary" className="mt-2" asChild><Link href="/">{words.back}</Link></Button>
    </CardSurface>
  );
}
