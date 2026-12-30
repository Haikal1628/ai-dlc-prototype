import { redirect } from "next/navigation";

/** The prototype's New request page: PRD 12.4 makes it a side panel, which comes later. Kept as a redirect so old links still land. */
export default function Page() {
  redirect("/aidlc");
}
