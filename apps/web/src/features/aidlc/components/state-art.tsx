"use client";

import dynamic from "next/dynamic";
import type { StateArtKind } from "@starterkit/ui/ds/state-art";

/** The picture of an empty or failed state (PRD 12.7), loaded when one shows; its room is kept, so nothing jumps. */
const Art = dynamic(() => import("@starterkit/ui/ds/state-art").then((m) => m.StateArt), { ssr: false, loading: () => <span className="block h-24" /> });

export const stateArt = (kind: StateArtKind) => <Art kind={kind} />;
