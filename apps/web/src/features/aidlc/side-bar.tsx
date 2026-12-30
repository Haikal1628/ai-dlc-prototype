"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@starterkit/ui/lib/cn";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@starterkit/ui/ui/dropdown-menu";
import { Icon } from "@starterkit/ui/ui/icon";
import { ChevronsUpDownIcon, NavOfficeIcon, NavPausedIcon, NavProjectsIcon, NavQueuedIcon, NavRunningIcon, SearchIcon } from "@starterkit/ui/ui/icons";
import { NewOrderMark } from "@/components/brand";
import { openPalette } from "@/components/shell/command-palette";
import { HelpPanel } from "./components/help-panel";
import { helpRole } from "./help-open";
import { useT } from "./i18n/lang";
import { NOW_HREF, barMode, held, nowCounts } from "./top-bar-model";
import { KillRow } from "./kill-row";
import { useBar } from "./top-bar";
import { useAidlcHomeData } from "./use-aidlc-home";
import { DOT_FILL } from "./dot-tone";
import { useOfficeScreen } from "./components/office-screen";

/** The office and three.js load only once the row is pressed (AGENTS.md §9). */
const OfficeEntry = dynamic(() => import("./components/office-entry"), { ssr: false });

/**
 * Sidebar v4 (PRD 0.83), the product's parts of the floating sidebar. Top: the project picker (the picked project or
 * "All projects", how many and the mode) and the search box with its shortcut. Below the menu: NOW (Running, Queued,
 * Paused with a dot and the live count, in the picker's scope) and PROJECTS (each project with its active runs, then its
 * parts (PRD 0.85), which open Home on that part). The Help panel is mounted here, since there is no top bar.
 */
export function AidlcSideTop() {
  const t = useT();
  const wide = useWide();
  const { projects, selected, pick } = useBar();
  const current = projects.find((p) => p.id === selected);
  const mode = t(`bar.mode.${barMode(projects, current)}`);
  const count = projects.length === 1 ? t("side.countOne") : t("side.count", { n: projects.length });
  return (
    <div className="grid gap-2 xl:gap-3">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" data-slot="project-picker" aria-label={t("bar.picker", { name: current?.name ?? t("bar.allProjects") })}
            className={cn("flex h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-lg px-1 text-left outline-none hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary data-[state=open]:bg-tray", wide("xl:justify-start xl:px-1.5"))}>
            <span aria-hidden="true" className="contents"><NewOrderMark className="size-9 shrink-0" /></span>
            <span className={cn("hidden min-w-0 flex-1 leading-tight", wide("xl:grid"))}>
              <span className="truncate text-body font-semibold text-fg">{current?.name ?? t("bar.allProjects")}</span>
              <span className="truncate text-caption text-fg-3">{current ? mode : `${count} · ${mode}`}</span>
            </span>
            <Icon icon={ChevronsUpDownIcon} className={cn("hidden size-4 shrink-0 text-fg-3", wide("xl:block"))} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuRadioGroup value={selected ?? ""} onValueChange={(v) => pick(v || null)}>
            <DropdownMenuRadioItem value="">{t("bar.allProjects")}<span className="ml-auto text-caption text-fg-3 tabular-nums">{projects.length}</span></DropdownMenuRadioItem>
            {projects.map((p) => <DropdownMenuRadioItem key={p.id} value={p.id}><span className="truncate">{p.name}</span>{!p.live && <span className="ml-auto text-caption text-fg-3">{t("bar.mode.sample")}</span>}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <button type="button" onClick={openPalette} aria-keyshortcuts="Meta+K Control+K" aria-label={t("bar.search")}
        className={cn("flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-tray px-2.5 text-left text-fg-3 transition-colors duration-(--dur-fast) hover:bg-inset", wide("xl:justify-start"))}>
        <Icon icon={SearchIcon} className="size-4 shrink-0" />
        <span className={cn("hidden min-w-0 flex-1 truncate text-body-sm", wide("xl:inline"))}>{t("bar.search")}</span>
        <span aria-hidden="true" className={cn("hidden shrink-0 rounded-xs bg-sheet px-1.5 text-caption text-fg-3", wide("xl:inline"))}>Ctrl K</span>
      </button>
    </div>
  );
}

const NOW_ICON = { running: NavRunningIcon, queued: NavQueuedIcon, paused: NavPausedIcon } as const;
/** PRD 1.14: every sidebar icon is two-tone, 1.6 wide and 20 px. */
const GLYPH = "nav-glyph size-5 shrink-0";
const DOT = { running: `${DOT_FILL.running} motion-safe:animate-pulse`, queued: DOT_FILL.queued, paused: DOT_FILL.paused } as const;

/** The labels show from xl; below it the sidebar is the rail with icons and dots only (Sidebar v4 has no collapse). */
function useWide() {
  return (cls: string) => cls;
}

function Group({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  const wide = useWide();
  return (
    <div role="group" aria-labelledby={`side-${id}`} className="mt-2 grid gap-0.5">
      <div aria-hidden="true" className={cn("mx-2 mb-2 border-t border-line", wide("xl:hidden"))} />
      <span id={`side-${id}`} className={cn("hidden px-3.5 pt-3 pb-1.5 text-caption font-medium tracking-wide text-fg-3 uppercase", wide("xl:block"))}>{label}</span>
      {children}
    </div>
  );
}

const ROW = "flex h-9 items-center justify-center gap-3 rounded-lg px-2.5 text-body font-medium text-fg-2 transition-colors duration-(--dur-fast) hover:bg-tray hover:text-fg";
const ROW_WIDE = "xl:h-10.5 xl:justify-start xl:px-3.5";

/**
 * "View in 3D" right above the kill switch (PRD 0.93, §12.12.5): a menu row, no box. It opens the 3D office full screen
 * at once on the run in focus, in the picker's scope; leaving it puts the focus back on the row. Everyone signed in has it,
 * also without a project (PRD 1.41): their office rests, since the API lists them no run.
 */
function OfficeRow() {
  const t = useT();
  const wide = useWide();
  const { selected } = useBar();
  const row = useRef<HTMLButtonElement>(null);
  const screen = useOfficeScreen(row);
  return (
    <>
      <button ref={row} type="button" data-slot="office-row" onClick={screen.open} aria-label={t("office.open")} title={t("office.open")}
        className={cn(ROW, wide(ROW_WIDE), "w-full outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary")}>
        <Icon icon={NavOfficeIcon} strokeWidth={1.6} className={GLYPH} />
        <span className={cn("hidden min-w-0 flex-1 truncate text-left", wide("xl:inline"))}>{t("office.open")}</span>
      </button>
      {screen.host && <OfficeEntry screen={screen} project={selected} />}
    </>
  );
}

export function AidlcSideExtra() {
  const t = useT();
  const path = usePathname();
  const wide = useWide();
  const { projects, selected, pick } = useBar();
  const search = useSearchParams();
  const onHome = path === "/aidlc";
  // NOW in the picker's scope: one project's own summary, else everyone's (the bar's own query, shared).
  const now = nowCounts(useAidlcHomeData(selected ?? undefined).data);
  const page = path.match(/^\/aidlc\/projects\/([0-9a-f-]{36})/i)?.[1] ?? null;
  // While AI is stopped in the whole scope, Running reads Held with a grey dot (PRD 0.84), for everyone.
  const hold = held(projects, selected);
  const word = (k: "running" | "queued" | "paused") => t(k === "running" && hold ? "side.held" : `side.${k}`);
  return (
    <>
      <Group id="now" label={t("side.now")}>
        {(["running", "queued", "paused"] as const).map((k) => (
          <Link key={k} href={NOW_HREF[k]} data-slot={`now-${k}`} aria-label={t("side.nowLabel", { label: word(k), n: now ? now[k] : "" })} className={cn(ROW, wide(ROW_WIDE))}>
            <span aria-hidden="true" className="relative size-5 shrink-0"><Icon icon={NOW_ICON[k]} strokeWidth={1.6} className={GLYPH} /><span className={cn("absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2 ring-sheet", k === "running" && hold ? "bg-fg-3" : DOT[k])} /></span>
            <span className={cn("hidden min-w-0 flex-1 truncate", wide("xl:inline"))}>{word(k)}</span>
            <span aria-hidden="true" className={cn("hidden text-caption text-fg-3 tabular-nums", wide("xl:inline"))}>{now ? now[k] : ""}</span>
          </Link>
        ))}
        <OfficeRow />
        <KillRow />
      </Group>
      {projects.length > 0 && (
        <Group id="projects" label={t("side.projects")}>
          {projects.flatMap((p) => [
            <Link key={p.id} href={`/aidlc/projects/${encodeURIComponent(p.id)}`} aria-current={p.id === page ? "page" : undefined}
              aria-label={t("side.projectRuns", { name: p.name, n: p.running + p.waiting })}
              className={cn(ROW, wide(ROW_WIDE), p.id === page && "bg-card text-fg shadow-xs ring-1 ring-line")}>
              <Icon icon={NavProjectsIcon} strokeWidth={1.6} className={cn(GLYPH, "nav-projects")} />
              <span className={cn("hidden min-w-0 flex-1 truncate", wide("xl:inline"))}>{p.name}</span>
              <span aria-hidden="true" className={cn("hidden text-caption text-fg-3 tabular-nums", wide("xl:inline"))}>{p.running + p.waiting}</span>
            </Link>,
            // The project's parts (PRD 0.85), each opening Home on that project and part; shown only with the labels.
            ...p.parts.map((x) => {
              const here = onHome && selected === p.id && search.get("part") === x.id;
              return (
                <Link key={`${p.id}/${x.id}`} href={`/aidlc?part=${encodeURIComponent(x.id)}`} onClick={() => pick(p.id)} data-slot="side-part"
                  aria-current={here ? "page" : undefined} aria-label={t("side.partRuns", { name: x.name, project: p.name, n: x.active })}
                  className={cn(ROW, "hidden h-8 pr-3.5 pl-11.5 text-body-sm font-normal", wide("xl:flex"), here && "bg-card text-fg shadow-xs ring-1 ring-line")}>
                  <span className="min-w-0 flex-1 truncate">{x.name}</span>
                  <span aria-hidden="true" className="text-fg-3 tabular-nums">{x.active}</span>
                </Link>
              );
            }),
          ])}
        </Group>
      )}
      <HelpPanel role={helpRole(projects, selected)} />
    </>
  );
}
