import type { ReactNode } from "react";
import { ApiError, errorText } from "@/lib/client/api";
import type { T } from "./i18n";
import { stateArt } from "./components/state-art";

/**
 * A list that failed to load (U14, mockup tampilan-kosong): with no answer at all, or a gateway that got none, it
 * couldn't reach the server, and nothing the viewer did is lost; any other failure keeps the screen's title and the
 * server's words. Try again either way. A module of its own, so a screen that shows it (the /users list) pulls in no
 * run or request code (DEC-040).
 */
export function listError(t: T, e: unknown, failed: string, onRetry: () => void): { title: string; cause: string; onRetry: () => void; art?: ReactNode } {
  const unreachable = !(e instanceof ApiError) || e.status === 502 || e.status === 503 || e.status === 504;
  return unreachable ? { title: t("ui.list.unreachable"), cause: t("ui.list.unreachableText"), onRetry, art: stateArt("error") } : { title: failed, cause: errorText(e), onRetry };
}
