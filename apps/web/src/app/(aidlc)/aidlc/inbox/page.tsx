import { redirect } from "next/navigation";

/** The prototype's Inbox page: PRD 12.4 (decision 0.31) makes it Decisions. Kept as a redirect so old links still land. */
export default function Page() {
  redirect("/aidlc/decisions");
}
