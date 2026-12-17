import { BRAND } from "@starterkit/shared/brand";

/**
 * The product mark (Alvien's choice, 17 Dec 2026): an open hexagon, the cell agents keep in order, with one side left
 * open for the person's decision, the accent dot. `small` is the 16 and 20 px drawing (favicon): a thicker line and a
 * bigger dot. Ink --brand-ink, dot --brand-accent.
 */
export function NewOrderMark({ className, small = false }: { className?: string; small?: boolean }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" role="img" aria-label={BRAND.name} className={className}>
      <path fill="none" stroke="var(--brand-ink)" strokeWidth={small ? 5.5 : 4.5} strokeLinecap="round" strokeLinejoin="round"
        d="M38.72,19.24 L38.72,32.5 L24,41 L9.28,32.5 L9.28,15.5 L19.88,9.38" />
      <circle data-brand-accent="" cx="31.36" cy="11.25" r={small ? 5.2 : 4.5} fill="var(--brand-accent)" />
    </svg>
  );
}
