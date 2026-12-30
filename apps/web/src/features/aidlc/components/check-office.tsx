"use client";
import { useMemo } from "react";
import { CHECK_STEPS } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import { checkMonitors, checkScene, checkWall } from "../check-office-model";
import { nowOf, type CheckEvent } from "../checks-model";
import { LangWords, useT } from "../i18n/lang";
import OfficeLayer from "./office-layer";
import type { OfficeScreenState } from "./office-screen";

/**
 * The 3D office at a security check: the same room as a request's. The console shows the scanners, the Security Engineer's
 * screens the code they open and what they say of it; everyone else rests or is at their own request.
 */
export default function CheckOffice({ check: c, events, screen }: { check: SecurityCheckDto; events: readonly CheckEvent[]; screen: OfficeScreenState }) {
  const t = useT(), now = nowOf(c), done = c.state === "done";
  const scene = useMemo(() => checkScene(now, c.state), [now, c.state]);
  const screens = useMemo(() => checkMonitors(t, c, events), [t, c, events]);
  const words = useMemo(() => {
    const copying = t("checks.doing.copy"), scan = t("checks.office.scan"), sift = t("checks.office.sift"), end = t("checks.office.done");
    return {
      "office.stage.rest": copying, "office.stage.ci": scan, "office.stage.qa": sift, "office.stage.done": end,
      "office.word.rest": t(c.state === "failed" ? "checks.state.failed" : "checks.state.running"), "office.word.ci": t("checks.office.scanWord"), "office.word.qa": t("checks.office.siftWord"), "office.word.done": t("checks.state.done"),
    } as const;
  }, [t, c.state]);
  const title = t("checks.office.title", { name: c.name });
  return (
    <LangWords words={words}>
      <OfficeLayer from={{ scene }} screen={screen} onClose={screen.close} title={title} run={title} project={c.name} cost={{ spentUsd: c.cost.usd }}
        narration={now ? t(`checks.doing.${now}`) : done ? t("checks.office.done") : t("checks.state.failed")} wall={checkWall(t, CHECK_STEPS, now, c.state)}
        check={{ screens, status: { security: now === "review" ? t("checks.step.review") : done ? t("checks.office.done") : t("checks.office.wait") } }} />
    </LangWords>
  );
}
