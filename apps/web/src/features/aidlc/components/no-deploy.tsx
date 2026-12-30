"use client";

import { Panel } from "@starterkit/ui/ds";
import { useT } from "../i18n/lang";
import { NewRequest } from "../top-bar";

/**
 * A request merged in a project with no deploy set up (PRD 8.6): its change is in the app's code and nothing is released.
 * Setting it up is an ordinary request of the project (kontrak G3 section 9), offered here with its words filled in; the
 * person reads, edits and sends them.
 */
export function NoDeploy({ project }: { project: string | null }) {
  const t = useT();
  return (
    <Panel title={t("title.noDeploy")}>
      <div data-slot="no-deploy" className="grid justify-items-start gap-4">
        <p className="m-0 max-w-prose text-body text-fg-2">{t("run.noDeploy")}</p>
        <NewRequest fix={{ label: t("run.deploySetUp"), project, text: () => t("run.deployText") }} />
      </div>
    </Panel>
  );
}
