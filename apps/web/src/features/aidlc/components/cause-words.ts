import type { useT } from "../i18n/lang";
import type { RollbackCause } from "../run-page";

/** Why a release was rolled back, in one sentence; `name` is the person who asked, when the account is still there. */
export function causeWords(t: ReturnType<typeof useT>, cause: RollbackCause, name: string | null): string {
  if (cause.code === "person") return name ? t("back.byPerson", { name, reason: cause.reason }) : t("back.asked", { reason: cause.reason });
  return cause.code === "unhealthy" ? t("back.unhealthy", { checks: cause.checks }) : t("back.failed");
}
