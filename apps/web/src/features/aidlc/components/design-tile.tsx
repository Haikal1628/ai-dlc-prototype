"use client";
import { Icon } from "@starterkit/ui/ui/icon";
import { ExternalLinkIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";

/** A picture to press, on the run's card and on the viewer's board. */
export const TILE = "grid w-full min-w-0 cursor-pointer gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid";
export const TILE_PICTURE = "card-lift block aspect-8/5 rounded-md border border-line bg-tray";

/** The design in Figma, for whoever has an account there. */
export function FigmaLink({ url }: { url: string }) {
  const t = useT();
  return (
    <a href={url} target="_blank" rel="noopener noreferrer"
      className="inline-flex shrink-0 items-center gap-1.5 rounded-xs text-body-sm text-fg-2 underline-offset-4 hover:text-fg hover:underline focus-visible:outline-2 focus-visible:outline-solid">
      {t("design.openFigma")}<Icon icon={ExternalLinkIcon} size={16} />
    </a>
  );
}
