"use client";

import { Component, type ReactNode } from "react";
import { isChunkError } from "../lib/chunk-error";
import { Button } from "../ui/button";
import { Icon } from "../ui/icon";
import { RefreshIcon } from "../ui/icons";
import { useKitT } from "./kit-words";
import { ErrorState } from "./states";

/** The "Reload page" action for a chunk that failed to load (retrying asks for the same missing file). */
export function ReloadButton() {
  const k = useKitT();
  return <Button size="sm" variant="secondary" onClick={() => window.location.reload()}><Icon icon={RefreshIcon} />{k("kit.reloadPage")}</Button>;
}

function PartOld() {
  const k = useKitT();
  return <ErrorState title={k("kit.partOld")} cause={k("kit.partOldText")} action={<ReloadButton />} />;
}

/**
 * Panel-level boundary for code loaded on demand (lazy charts, LazyMount): a chunk that failed to load takes down only
 * this part, which offers "Reload page"; any other error goes on up to the page's error boundary.
 */
export class ChunkBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  render() {
    const { error } = this.state;
    if (error == null) return this.props.children;
    if (!isChunkError(error)) throw error;
    return <PartOld />;
  }
}
