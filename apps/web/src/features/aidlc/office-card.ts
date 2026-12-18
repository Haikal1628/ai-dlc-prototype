import type { T } from "./i18n";
import { deskRole } from "./network";
import { OFFICE_ROLE } from "./office-layout";
import type { OfficeScene, OfficeWho } from "./office-model";

/**
 * What the 3D office says about someone when the pointer or keyboard focus is on them or their desk (PRD §12.12.7): the
 * role, the status (the desk's own words with its counter, as the 2D network says it), the run they are on, and for a
 * person whose turn it is, that the decision waits on them. No floating labels otherwise; screen readers get the same
 * words through the roster.
 */
export function officeCard(t: T, scene: Pick<OfficeScene, "who" | "chair">, who: OfficeWho, o: { status?: string; run: string }): { title: string; lines: string[] } {
  const it = scene.who[who], turn = scene.chair === who;
  const status = (!turn && o.status) || `${t(`office.place.${it.place}`)} · ${t(`office.doing.${it.doing}`)}`;
  const onRun = it.place !== "out" && it.doing !== "idle";
  return { title: deskRole(t, { role: OFFICE_ROLE[who] }), lines: [status, ...(onRun ? [o.run] : []), ...(turn ? [t("office.turn")] : [])] };
}
