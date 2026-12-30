"use client";

import dynamic from "next/dynamic";

/**
 * The starter kit's Users page, for a deployment that shows the starter modules (STARTER_MODULES). /users is one route
 * with two screens, and a page's first load holds every client screen its server page imports, so People and access
 * would carry this one too. In a chunk of its own it is fetched only where it is shown. It still renders on the server
 * (no `ssr: false`): its list is in the first HTML (no-flicker.spec.ts).
 */
export const StarterUsersPage = dynamic(() => import("./users-page").then((m) => m.UsersPage));
