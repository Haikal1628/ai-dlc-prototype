"use client";

import type { RunState } from "@starterkit/shared/aidlc/run";

/** The run page's Files tab (PRD 0.95, Q18), loaded on demand: filled in by the next step. */
export default function FilesTab({ run }: { run: RunState }) {
  return <div data-slot="files-tab">{run.title}</div>;
}
