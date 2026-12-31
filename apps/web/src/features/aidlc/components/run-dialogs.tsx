"use client";
import type { ComponentProps } from "react";
import CheckQaDialog from "./check-qa-dialog";
import MoveFullDialog from "./move-full-dialog";
import ReopenDialog from "./reopen-dialog";
import StopDialog from "./stop-dialog";
import TryAgainDialog from "./try-again-dialog";

export type RunDialog = "path" | "stop" | "reopen" | "tryAgain" | "review";
type Review = Pick<ComponentProps<typeof CheckQaDialog>, "verdictSeq" | "pass" | "mine">;

/**
 * The dialogs the run page opens from its ⋯ menu (Stop also from the card of the agent at work), loaded together on first
 * use: one lazy part costs the page's first load less than one each (DEC-067). `review`: what the API offers this person
 * to check (PRD 11.1); once it no longer does, the dialog goes.
 */
export default function RunDialogs({ open, space, id, own, review, onClose }: { open: RunDialog; space: string; id: string; own: boolean; review: Review | null; onClose: () => void }) {
  if (open === "path") return <MoveFullDialog space={space} id={id} onClose={onClose} />;
  if (open === "stop") return <StopDialog space={space} id={id} own={own} onClose={onClose} />;
  if (open === "reopen") return <ReopenDialog space={space} id={id} onClose={onClose} />;
  if (open === "tryAgain") return <TryAgainDialog space={space} id={id} onClose={onClose} />;
  return review ? <CheckQaDialog space={space} id={id} {...review} onClose={onClose} /> : null;
}
