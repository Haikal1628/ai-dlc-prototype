"use client";

import { createContext, type ReactNode, useContext } from "react";
import { Button } from "../ui/button";
import { Icon, type IconData } from "../ui/icon";
import { ChevronDownIcon } from "../ui/icons";
import { cn } from "../lib/cn";
import { CardSurface } from "./card-surface";
import { LegendFoot, type LegendItem, StatusLegend } from "./status-legend";
import { BulkToolbar, type BulkToolbarState } from "./bulk-toolbar";
import { useKitT } from "./kit-words";

/**
 * Panel = tray + card, the v3 signature (spec §5.4).
 * - Tray: radius 20, --tray, 1 px line, padding 4. Header on the tray: 44 px, padding 0 16 (its title on the line of the card's content, audit 2 A2), optional 16 px fg-2
 *   icon, `title-3` (600) title, optional count pill, caption (`description`) after a middot, actions right.
 * - `tone="quiet"`: a history region (run history, activity, past decisions) that should read after the page's
 *   summary and actions: no tray fill (the 1 px line stays), the title in fg-2. The card inside is unchanged.
 * - Card: radius 16, --card, 1 px line, padding 16 (`flush` = no padding, e.g. a table: the table is
 *   the card, its header row sits on the tray tint). The card grows (`flex-1`) so siblings in a row share height.
 * - `footnote`: caption under the card (StaleNote, sources), padding 8 12.
 * - `notice`: information before the content, inset 12 on every side in a flush card; otherwise 12 below it.
 * - `variant="flat"`: card only inside an existing floating dialog; the header then sits inside the card.
 * - `cards`: render several cards side by side inside one tray (KPI strip, legend cards): pass the cards as
 *   children and set `cards` so no outer card wraps them.
 * - `tabs`: views that swap the card's content are its head (PRD 1.16): `Segmented look="tabs"` or a `TabsList`, in the
 *   title's place, which then only names the card for screen readers.
 * - `size="roomy"`: 20 x 24 px padding (the AI-DLC screens); the default stays 16.
 * - `legendAt="foot"`: the legend is written out at the card's foot, right-aligned, instead of the info button.
 * - `legend`: the statuses this card shows; an info button at the end of the header opens their `StatusLegend`
 *   (the only place a status legend is rendered).
 * - `toolbar`: a list's search and filters (`Toolbar`) on the title row, right of "Users 51" (ui-standard §1 item 4);
 *   it wraps under the title when the row is narrow, and the description moves to its own line under them.
 * - No `children`: the header alone, no card: a detail section with nothing to show says so in `description` on its
 *   one line, with its action (ui-standard §1b).
 * - `collapsible`: below desktop (xl) a "Show <what>" / "Hide <what>" button folds the card away, so a side pane
 *   stacks above or below the main one without pushing it down; from xl the card always shows (CSS, one DOM).
 */
/** The heading a Panel titles itself with: h2, or h3 inside a PageZone (whose title is the h2). */
export const PanelHeading = createContext<"h2" | "h3">("h2");

export function Panel({ title, description, actions, children, flush, className, icon, count, footnote, notice, variant: _variant, tone, cards, bodyClassName, legend, legendAt = "head", tabs, size, toolbar, bulk, collapsible }: {
  title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; flush?: boolean; className?: string;
  icon?: IconData; count?: ReactNode; footnote?: ReactNode; variant?: "tray" | "flat"; cards?: boolean; bodyClassName?: string;
  legend?: readonly LegendItem[]; legendAt?: "head" | "foot"; tabs?: ReactNode; size?: "roomy"; toolbar?: ReactNode; tone?: "quiet";
  notice?: ReactNode;
  /** Replace the header controls in its existing footprint; the normal header alone determines its height. */
  bulk?: BulkToolbarState;
  collapsible?: { open: boolean; onOpenChange: (open: boolean) => void; what: string };
}) {
  const k = useKitT();
  const fold = collapsible && (
    <Button type="button" variant="ghost" size="sm" aria-expanded={collapsible.open} className="xl:hidden" onClick={() => collapsible.onOpenChange(!collapsible.open)}>
      {collapsible.open ? k("kit.hide") : k("kit.show")} {collapsible.what}<Icon icon={ChevronDownIcon} className={cn("size-4 transition-transform duration-(--dur-fast)", collapsible.open && "rotate-180")} />
    </Button>
  );
  if (collapsible && !collapsible.open) bodyClassName = cn(bodyClassName, "max-xl:hidden");
  if (fold) actions = <>{actions}{fold}</>;
  const quiet = tone === "quiet";
  const level = useContext(PanelHeading);
  const roomy = size === "roomy";
  const infoLegend = legendAt === "head" ? legend : undefined;
  const titleClass = tabs ? "sr-only" : cn("text-title-3", quiet ? "text-fg-2" : "text-fg");
  const header = (title || tabs || actions || infoLegend || toolbar) && (
    <header className={cn("flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1", cards ? "py-1.5" : tabs ? "gap-x-4 border-b border-line px-card" : roomy ? "px-card pt-5 pb-3" : "px-card pt-3 pb-2")}>
      {icon && <Icon icon={icon} className="size-4 shrink-0 text-fg-2" />}
      {title && (level === "h3" ? <h3 className={titleClass}>{title}</h3> : <h2 className={titleClass}>{title}</h2>)}
      {tabs}
      {count != null && <span data-slot="panel-count" className="text-body-sm text-fg-3 tabular">{count}</span>}
      {/* Phone: the description takes its own line under the title row, without the middot. Wider: it wraps inside
          its own box (from 12rem) before it pushes the actions or the legend button onto a line of their own. */}
      {description && (toolbar
        ? <p className="order-4 basis-full text-body-sm text-fg-3">{description}</p>
        : <p className="min-w-0 grow basis-48 text-body-sm text-fg-3 max-md:order-last max-md:basis-full"><span aria-hidden="true" className="mr-2 text-fg-4 max-md:hidden">·</span>{description}</p>)}
      {/* With a toolbar: phone = title row with the actions, then the toolbar, then the description; wider = title,
          toolbar, actions on one row, the description under it. */}
      {/* Beside tabs the toolbar needs 30rem for one row (search, Views, Columns); with less it takes the row under the tabs whole. */}
      {toolbar && <div className={cn("order-2 flex min-w-0 grow max-md:basis-full *:w-full md:*:justify-end", tabs ? "basis-120 py-1.5" : "basis-96")}>{toolbar}</div>}
      {/* z-1: an action's 44 px touch area reaches past the header, over the first row of a flush table. */}
      {(actions || infoLegend) && <div className={cn("relative z-1 ml-auto flex flex-wrap items-center gap-2", toolbar && "order-1 md:order-3")}>{actions}{infoLegend && <StatusLegend items={infoLegend} />}</div>}
    </header>
  );
  const shownHeader = bulk ? <BulkToolbar bulk={bulk} className="rounded-t-xl bg-card">{header}</BulkToolbar> : header;
  const note = footnote && <div className={cn("px-card pt-2 pb-3 text-caption text-fg-3", roomy && "pb-4")}>{footnote}</div>;
  const foot = legend && legendAt === "foot"
    ? <>{note}<LegendFoot items={legend} /></>
    : note;
  const content = notice ? <><div data-slot="panel-notice" className={flush && !cards ? "p-3" : "pb-3"}>{notice}</div>{children}</> : children;
  // decision 33: "flat" and the default are the same one card now; `variant` stays for callers that pass it.
  return <CardSurface header={shownHeader} footer={foot} className={className} bodyClassName={bodyClassName} flush={flush} cards={cards} roomy={roomy}>{content}</CardSurface>;
}
