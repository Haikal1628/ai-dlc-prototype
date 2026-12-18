import { BRAND } from "@starterkit/shared/brand";
import { MarkTile } from "./mark-tile";

/**
 * The product mark, logo v2 (Alvien, 18 Dec 2026; PRD 0.71, decision 33 item 7): a rounded tile in --brand-ink with the
 * N and the decision dot cut out. `small` is the 16 and 20 px drawing (favicon size): wider cuts.
 */
export function NewOrderMark({ className, small = false }: { className?: string; small?: boolean }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" role="img" aria-label={BRAND.name} className={className}>
      <MarkTile small={small} />
    </svg>
  );
}
