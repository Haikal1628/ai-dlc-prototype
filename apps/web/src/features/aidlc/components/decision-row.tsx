"use client";

import type { ReactNode } from "react";

/** A label and its value in a decision card's tray. */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div data-slot="decision-row" className="grid gap-x-4 gap-y-1 sm:grid-cols-[9rem_1fr]">
      <dt className="text-body-sm text-fg-3">{label}</dt>
      <dd className="m-0 min-w-0 text-body text-fg">{children}</dd>
    </div>
  );
}
