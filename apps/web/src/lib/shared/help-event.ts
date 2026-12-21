/**
 * The Help panel's two window events (Help v2, design 18 Dec 2026): the shell's Help item asks the panel to open or
 * close (`HELP_TOGGLE`), and the panel tells the shell whether it is open (`HELP_STATE`, detail `{ open }`), so the
 * item can say aria-expanded. The shell can't import a feature; both sides import these names.
 */
export const HELP_TOGGLE = "app:help-toggle";
export const HELP_STATE = "app:help-state";
export const HELP_PANEL_ID = "help-panel";
export type HelpState = { open: boolean };
