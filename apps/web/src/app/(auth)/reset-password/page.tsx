import type { Metadata } from "next";
import { ResetForm } from "@/features/auth/reset-form";
import { authWordsOf } from "@/features/auth/words";
import { viewerLang } from "@/lib/server/viewer-lang";

export const generateMetadata = async (): Promise<Metadata> => ({ title: authWordsOf(await viewerLang())["reset.title"] });

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <ResetForm token={typeof token === "string" ? token : null} />;
}
