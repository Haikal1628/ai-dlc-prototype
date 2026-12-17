import type { ReactNode } from "react";
/**
 * The sign-in form's frame: the heading, the line under it and the form, on the page's plain sheet (no card: the
 * sign-in layout puts the story panel beside it, PRD 12.4 "Halaman masuk"). Authentication and provider wiring stay
 * in the feature.
 */
export function AuthCard({ title, description, children, headingLevel = 1 }: { title: string; description?: ReactNode; children: ReactNode; headingLevel?: 1 | 2 }) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return <div className="animate-enter grid w-full max-w-95 gap-6"><div className="grid gap-1"><Heading className="font-heading text-title-1 text-fg">{title}</Heading>{description && <p className="text-body-sm text-fg-2">{description}</p>}</div>{children}</div>;
}
