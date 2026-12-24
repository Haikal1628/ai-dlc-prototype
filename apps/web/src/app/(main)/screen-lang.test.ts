import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Decision 6: /users below its list and /audit/* follow the viewer's language in the product, and the starter kit's
// pages stay English whatever the language cookie says.
const env = vi.hoisted(() => ({ starter: false, lang: "id" as "en" | "id" }));
vi.mock("@/lib/server/config", () => ({ config: () => ({ STARTER_MODULES: env.starter }) }));
vi.mock("@/lib/server/viewer-lang", () => ({ viewerLang: async () => env.lang }));
vi.mock("@/lib/server/page-guard", () => ({
  requirePagePermission: vi.fn(async () => ({ user: { id: "me" }, perms: [], grantablePermissions: [] })),
  guardedTitle: vi.fn(async (title: string) => ({ title })),
  mayOpen: () => false,
}));
vi.mock("@/lib/server/prefetch", () => ({
  Prefetch: ({ children }: { children: ReactNode }) => children,
  reads: new Proxy({}, { get: () => () => ({ key: ["x"], path: "/api/x" }) }),
  toSearch: () => new URLSearchParams(),
}));

import { ScreenWordsProvider } from "@/components/screen-words";
import ActivityPage, { generateMetadata as activityTitle } from "./audit/activity/page";
import AuthPage, { generateMetadata as authTitle } from "./audit/auth/page";
import UserPage, { generateMetadata as userTitle } from "./users/[id]/page";
import EditPage, { generateMetadata as editTitle } from "./users/[id]/edit/page";
import NewPage, { generateMetadata as newTitle } from "./users/new/page";
import UsersListPage, { generateMetadata as usersTitle } from "./users/page";

/** The words the page hands its screens: the ScreenWordsProvider in its tree (undefined when it renders none). */
function wordsIn(node: ReactNode): unknown {
  if (!isValidElement(node)) return undefined;
  const el = node as ReactElement<{ words?: unknown; children?: ReactNode }>;
  if (el.type === ScreenWordsProvider) return el.props.words;
  return [el.props.children].flat().map(wordsIn).find((w) => w !== undefined);
}

const id = { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000001" }), searchParams: Promise.resolve({}) };
const pages = [
  { name: "/audit/activity", page: () => ActivityPage({ searchParams: Promise.resolve({}) }), prefix: "action." },
  { name: "/audit/auth", page: () => AuthPage({ searchParams: Promise.resolve({}) }), prefix: "event." },
  { name: "/users/[id]", page: () => UserPage(id), prefix: "user." },
  { name: "/users/[id]/edit", page: () => EditPage(id), prefix: "form." },
  { name: "/users/new", page: () => NewPage(), prefix: "form." },
  { name: "/users", page: () => UsersListPage({ searchParams: Promise.resolve({}) }), prefix: "time." },
];

beforeEach(() => { env.lang = "id"; });

describe("the language of the people and audit pages", () => {
  it("in the product, with the cookie on id: the screens get Indonesian words, only those they read", async () => {
    env.starter = false;
    for (const p of pages) {
      const words = wordsIn(await p.page()) as { lang: string; words: Record<string, string> };
      expect(words.lang, p.name).toBe("id");
      expect(Object.keys(words.words).some((k) => k.startsWith(p.prefix)), p.name).toBe(true);
      expect(Object.keys(words.words).some((k) => k.startsWith("kit.") || k.startsWith("aidlc.")), p.name).toBe(false);
    }
    expect(await activityTitle()).toEqual({ title: "Audit" });
    expect(await userTitle()).toEqual({ title: "Pengguna" });
    expect(await editTitle()).toEqual({ title: "Ubah pengguna" });
    expect(await newTitle()).toEqual({ title: "Pengguna baru" });
    expect(await usersTitle()).toEqual({ title: "Orang dan akses" });
  });

  it("the starter kit's pages stay English with the cookie on id", async () => {
    env.starter = true;
    for (const p of pages) expect(wordsIn(await p.page()) ?? null, p.name).toBeNull();
    expect(await activityTitle()).toEqual({ title: "Activity log" });
    expect(await authTitle()).toEqual({ title: "Sign-in log" });
    expect(await userTitle()).toEqual({ title: "User" });
    expect(await editTitle()).toEqual({ title: "Edit user" });
    expect(await newTitle()).toEqual({ title: "New user" });
    expect(await usersTitle()).toEqual({ title: "Users" });
  });

  it("in the product in English: no words to send, the screens' own English", async () => {
    env.starter = false; env.lang = "en";
    for (const p of pages) expect(wordsIn(await p.page()) ?? null, p.name).toBeNull();
  });
});
