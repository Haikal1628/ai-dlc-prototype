import { ARTIFACTS } from "@starterkit/shared/aidlc/events";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

/** The documents of the product phase by name, where each goes in the project, and what a product run may leave there. */
/** `BEFORE`: the screens of an app as they were when its new look was made. */
export const PRD = "prd.md", GUIDE = "architecture.md", REQUESTS = "requests.json", REFERENCES = "references.md", DESIGN = "DESIGN.md", PAGES = "prototype", PICTURES = "pictures", BEFORE = "before";
export const PRODUCT_DOCS = "docs/product/";
/** The product's PRD, as a person approved it. */
export const PRODUCT_PRD = `${PRODUCT_DOCS}${PRD}`;
export const PLACES: Readonly<Record<string, string>> = { [PRD]: PRODUCT_PRD, [GUIDE]: `${PRODUCT_DOCS}${GUIDE}`, [REQUESTS]: `${PRODUCT_DOCS}${REQUESTS}`, [DESIGN]: DESIGN };
export const REFERENCES_FILE = `${PRODUCT_DOCS}${REFERENCES}`;
/** The approved screens in the run's folder: something to look at, never code of the app. */
export const SHOWN = "product";

export function productMay(file: string, runDir: string): boolean {
  if (file === REFERENCES_FILE || Object.values(PLACES).includes(file) || file === `${runDir}${ARTIFACTS.product}`) return true;
  return [PAGES, PICTURES, BEFORE].some((d) => file.startsWith(`${runDir}${SHOWN}/${d}/`));
}
/** The newest approved screens the project holds, as a folder in it; null when it has none. */
export function approvedScreens(dir: string): string | null {
  const runs = path.join(dir, ".aidlc/runs");
  const ids = existsSync(runs) ? readdirSync(runs).filter((n) => /^\d+$/.test(n) && existsSync(path.join(runs, n, SHOWN, PAGES))).map(Number) : [];
  return ids.length ? `.aidlc/runs/${Math.max(...ids)}/${SHOWN}/` : null;
}
