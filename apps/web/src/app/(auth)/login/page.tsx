import type { Metadata } from "next";
import { afterSignIn } from "@starterkit/ui/lib/safe-path";
import { LoginForm } from "@/features/auth/login-form";
import { authWordsOf, type AuthKey } from "@/features/auth/words";
import { trustedAccounts } from "@/lib/server/device";
import { oauthProviders } from "@/lib/server/oauth";
import { viewerLang } from "@/lib/server/viewer-lang";

export const generateMetadata = async (): Promise<Metadata> => ({ title: authWordsOf(await viewerLang())["signIn"] });

/** `?error=` set by the Google/Apple callback (apps/web/src/app/api/auth/oauth/[provider]/callback). */
const ERRORS: Record<string, AuthKey> = {
  oauth: "login.oauthFailed",
  inactive: "error.inactive",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[]; error?: string | string[] }> }) {
  const { next, error } = await searchParams;
  const failed = typeof error === "string" ? ERRORS[error] : undefined;
  return (
    <LoginForm next={afterSignIn(typeof next === "string" ? next : null)} providers={await oauthProviders()} accounts={await trustedAccounts()}
      error={failed ? authWordsOf(await viewerLang())[failed] : null} />
  );
}
