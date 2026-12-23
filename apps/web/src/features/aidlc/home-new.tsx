"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { Button } from "@starterkit/ui/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@starterkit/ui/ui/dropdown-menu";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, ChevronDownIcon } from "@starterkit/ui/ui/icons";
import { useT } from "./i18n/lang";
import { NewRequest, useNewRequest } from "./top-bar";

const NewProjectDialog = dynamic(() => import("./new-project-dialog").then((m) => m.NewProjectDialog), { ssr: false });

/**
 * Home's one button (PRD 12.4, 1.30; Alvien, 23 Dec 2026): "New" opens New request and New project. Someone who may not
 * create projects has one thing to start here, so they keep New request itself, one press as before.
 */
export function HomeNew() {
  const t = useT();
  // The menu item that opened a modal is gone when it closes, so focus goes back to the button itself, after the modal's exit.
  const spot = useRef<HTMLSpanElement>(null);
  const back = () => requestAnimationFrame(() => requestAnimationFrame(() => { if (document.activeElement === document.body) spot.current?.querySelector("button")?.focus(); }));
  const { home, reason, start, dialog } = useNewRequest(undefined, back);
  const [creating, setCreating] = useState(false);
  if (!home?.canCreateProject) return <NewRequest />;
  return (
    <>
      <span ref={spot} className="inline-flex shrink-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="create-solid" size="sm" className="shrink-0" data-help="new-request">
              <Icon icon={AddIcon} className="size-4" />{t("home.new")}<Icon icon={ChevronDownIcon} className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuItem disabled={!!reason} onSelect={start}>
              <span className="grid min-w-0"><span>{t("bar.new")}</span><span className="text-caption text-fg-3">{reason ?? t("home.newRequestHint")}</span></span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setCreating(true)}>
              <span className="grid min-w-0"><span>{t("projects.new")}</span><span className="text-caption text-fg-3">{t("home.newProjectHint")}</span></span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
      {dialog}
      {creating && <NewProjectDialog root={home.projectsRoot} githubPush={home.githubPush} onClose={() => { setCreating(false); back(); }} />}
    </>
  );
}
