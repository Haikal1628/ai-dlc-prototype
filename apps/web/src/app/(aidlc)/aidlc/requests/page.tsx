import { redirect } from "next/navigation";

/** The prototype's request list page: PRD 12.4 folds it into Home. Kept as a redirect so old links still land. */
export default function Page() {
  redirect("/aidlc");
}
