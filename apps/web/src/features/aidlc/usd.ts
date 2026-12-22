import { formatMinor } from "@starterkit/ui/lib/format";

/**
 * Dollars as the page shows them: "$1.40". Its own file, so the admin screens that show a cost don't load the run page's
 * helpers and the run model behind them (bundle budget, DEC-040).
 */
export const usdText = (n: number) => "$" + formatMinor(BigInt(Math.round(n * 100)), 2);
