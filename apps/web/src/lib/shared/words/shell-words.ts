/**
 * The English of the shared parts the people screens use (and other pages, the starter kit's included): a detail page's
 * not-found state, the sessions table, the trusted devices panel and the header's time controls. Each part imports only
 * its own group, so a page carries only the English it shows (DEC-040). Translated in the AI-DLC catalog (`id.ts`).
 */
/** A detail page whose record is gone. */
export const NOT_FOUND_WORDS = {
  "notFound.title": "This {noun} doesn't exist",
  "notFound.text": "It may have been deleted. The {list} page lists every {noun} that exists.",
  "notFound.goTo": "Go to {list}",
} as const;

/** The sessions table. */
export const SESSIONS_WORDS = {
  "sessions.device": "Device",
  "sessions.ip": "IP address",
  "sessions.lastActive": "Last active",
  "sessions.stale": "Couldn't refresh the sessions; showing the ones loaded before.",
  "sessions.none": "No active sessions. {hint}",
  "sessions.loadFailed": "Couldn't load sessions",
  "sessions.empty": "No active sessions",
} as const;

/** The trusted devices panel. */
export const DEVICES_WORDS = {
  "devices.title": "Trusted devices",
  "devices.device": "Device",
  "devices.ip": "IP address",
  "devices.lastUsed": "Last used",
  "devices.trustEnds": "Trust ends",
  "devices.none": "No trusted devices. {hint}",
  "devices.stale": "Couldn't refresh the trusted devices; showing the last loaded list.",
  "devices.actions": "Actions for the trusted device {name}",
  "devices.remove": "Remove trust",
  "devices.loadFailed": "Couldn't load the trusted devices",
  "devices.empty": "No trusted devices",
  "devices.removeTitle": "Remove this trusted device",
  "devices.removeImpact1": "The next sign-in on that browser asks for the password again.",
  "devices.removeImpact2": "Sessions already signed in there stay signed in.",
  "devices.removed": "Removed the trust of {name}.",
} as const;

/** The header's time and refresh controls. */
export const TIME_WORDS = {
  "time.pausedForm": "Refresh is paused on forms and pages without live data.",
  "time.notReady": "Refresh is available once the page data is ready.",
  "time.pausedOffline": "Refresh is paused while offline.",
  "time.pausedHidden": "Refresh is paused while this tab is hidden.",
  "time.refreshed": "Data refreshed.",
  "time.refreshFailed": "Couldn't refresh data.",
  "time.refreshFailedText": "Your previous data is kept. Try again.",
  "time.controls": "Page time controls",
  "time.previous": "Previous time range",
  "time.next": "Next time range",
} as const;
