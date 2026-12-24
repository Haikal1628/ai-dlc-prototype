import type { Metadata } from "next";
import { ForgotForm } from "@/features/auth/forgot-form";
import { authWordsOf } from "@/features/auth/words";
import { viewerLang } from "@/lib/server/viewer-lang";

export const generateMetadata = async (): Promise<Metadata> => ({ title: authWordsOf(await viewerLang())["forgot.pageTitle"] });

export default function ForgotPasswordPage() {
  return <ForgotForm />;
}
