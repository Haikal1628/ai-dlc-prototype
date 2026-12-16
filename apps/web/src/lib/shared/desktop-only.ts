/**
 * Desktop-only pages (DEC-066, PRD decision 10): /aidlc and every page below it work from DESKTOP_MIN_WIDTH up and are
 * exempt from the phone and tablet rules of AGENTS §7 (the 390 px check, the tablet and mobile E2E projects). Below that
 * width they show a banner that never covers content, and at high zoom Home and the Decision card still work (WCAG 1.4.10).
 */
export const DESKTOP_MIN_WIDTH = 1280;
const DESKTOP_ONLY = ["/aidlc"] as const;
export const desktopOnly = (path: string): boolean => DESKTOP_ONLY.some((p) => path === p || path.startsWith(`${p}/`));
