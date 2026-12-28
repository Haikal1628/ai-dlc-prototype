"use client";

import { useState } from "react";
import { focusBack, openerNow } from "@starterkit/ui/ds";

/**
 * `onCloseAutoFocus` of a dialog mounted on click: it has no Radix trigger, so closing it would leave the keyboard on the
 * body. Focus goes back to the button that opened it (or the button of the menu whose item did), else the page's h1.
 */
export function useGiveBack() {
  const [opener] = useState(openerNow);
  return (e: Event) => { e.preventDefault(); focusBack(opener); };
}
