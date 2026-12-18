import type { ConnectionProvider } from "@starterkit/shared/contracts/me";

export const PROVIDERS = [{ id: "google", label: "Google" }, { id: "apple", label: "Apple" }] as const;

/**
 * The sign-in card's provider buttons: only those the server has set up (PRD 0.67). People are invited by an Admin, so a
 * provider that is off is not shown at all rather than shown blocked.
 */
export const shownProviders = (providers: Record<ConnectionProvider, boolean>) => PROVIDERS.filter((p) => providers[p.id]);
