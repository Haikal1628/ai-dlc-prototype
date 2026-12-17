"use client";
import { Panel } from "@starterkit/ui/ds";
import { PageHeader } from "@/components/shell/page-header";
import { helpGlossary, VERDICTS, verdictHelp } from "./help";
import { useT } from "./i18n/lang";

/**
 * Help (PRD 12.4 Bantuan, "Cara kerja AI-DLC"): the glossary and what each QA verdict means and leads to, from the W3 help
 * catalog. A page for now, reached from the sidebar; the PRD's side panel on every page comes with the global elements.
 */
export function AidlcHelpScreen() {
  const t = useT();
  return (
    <div className="grid gap-section">
      <PageHeader title={t("help.title")} description={t("help.intro")} />
      <Panel title={t("help.glossary")}>
        <dl className="m-0 grid gap-4">
          {helpGlossary(t).map((g) => (
            <div key={g.key} className="grid gap-1">
              <dt className="text-body font-medium text-fg">{g.term}</dt>
              <dd className="m-0 text-body-sm text-fg-2">{g.definition}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title={t("help.verdicts")}>
        <dl className="m-0 grid gap-4">
          {VERDICTS.map((v) => {
            const h = verdictHelp(t, v);
            return (
              <div key={v} className="grid gap-1">
                <dt className="font-mono text-body font-medium text-fg">{v}</dt>
                <dd className="m-0 text-body-sm text-fg-2">{h.means} {h.next}</dd>
              </div>
            );
          })}
        </dl>
      </Panel>
    </div>
  );
}
