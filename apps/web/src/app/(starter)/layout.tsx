import { SignedInFrame } from "@/app/_frame/signed-in-frame";

/**
 * The starter kit's modules (nav `starter`: dashboard pages, projects, approvals, spaces, reports, mappings,
 * permissions, workflows, integrations, the sign-in log, the design system): the same signed-in frame as (main),
 * without the AI-DLC shell parts. They show none of them (while the deployment hides the starter modules these pages
 * answer "Page not found"), so their first load carries none of features/aidlc. URLs are unchanged: a route group
 * adds no path segment.
 */
export default function StarterLayout({ children }: { children: React.ReactNode }) {
  return <SignedInFrame>{children}</SignedInFrame>;
}
