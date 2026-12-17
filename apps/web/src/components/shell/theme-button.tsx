"use client";

import { useTheme } from "next-themes";
import { Icon } from "@starterkit/ui/ui/icon";
import { ThemeDarkIcon, ThemeLightIcon } from "@starterkit/ui/ui/icons";
import { Button } from "@starterkit/ui/ui/button";

const LABEL = "Switch theme";

/**
 * The theme in the top bar (decision 33; Alvien 17 Dec: in the bar and still in the account menu of the sidebar footer).
 * One press switches light and dark. The server doesn't know the viewer's theme, so both icons render and the `.dark`
 * class shows one: no flicker, no mismatch.
 */
export function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button type="button" variant="secondary" size="icon" aria-label={LABEL} title={LABEL} className="shrink-0"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <span data-icon="light" className="hidden dark:inline"><Icon icon={ThemeLightIcon} className="size-4" /></span>
      <span data-icon="dark" className="inline dark:hidden"><Icon icon={ThemeDarkIcon} className="size-4" /></span>
    </Button>
  );
}
