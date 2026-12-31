"use client";
import { Panel } from "@starterkit/ui/ds";
import { PageHeader } from "@/components/shell/page-header";
import { HelpBody } from "./components/help-body";
import { helpRole } from "./help-v2";
import { useSearchParams } from "next/navigation";
import { useT } from "./i18n/lang";
import { useBar } from "./top-bar";

/**
 * /aidlc/help (Help v2, design 18 Dec 2026): the panel's fallback page, for a link opened before the app's script, in
 * a new tab or from elsewhere. The same three tabs and search, full width; no Show me, since the controls it points at
 * live on other pages. The sidebar's Help item opens the panel instead once the panel is there.
 */
export function AidlcHelpScreen() {
  const t = useT();
  const { projects, selected } = useBar();
  // A training comes back here, to its own tab.
  const training = useSearchParams().get("tab") === "training";
  return (
    <div className="grid gap-6">
      <PageHeader title={t("help.title")} description={t("ui.list.help.lead")} />
      <Panel size="roomy" className="max-w-3xl">
        <HelpBody page={null} start={training ? "training" : undefined} role={helpRole(projects, selected)} />
      </Panel>
    </div>
  );
}
