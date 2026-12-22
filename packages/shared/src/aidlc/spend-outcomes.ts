/**
 * What happened to a request, in the plain words of the "Cost per request" table. Its own file, free of the run model,
 * so a screen that only lists the words doesn't load the run code (bundle budget, DEC-040).
 */
export const SPEND_OUTCOMES = ["added", "running", "waiting", "paused", "rejected", "stopped"] as const;
export type SpendOutcome = (typeof SPEND_OUTCOMES)[number];
