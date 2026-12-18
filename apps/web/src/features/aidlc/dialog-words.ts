import type { T } from "./i18n";

/** The kit dialogs' own words (Impact, Cancel, Close) in the viewer's language (id mapping); a screen's own label still wins. */
export const dialogWords = (t: T) => ({ impactLabel: t("dialog.impact"), cancelLabel: t("dialog.cancel"), closeLabel: t("dialog.close") });
