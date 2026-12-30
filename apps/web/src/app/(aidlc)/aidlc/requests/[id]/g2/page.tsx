import { redirect } from "next/navigation";
import { runId } from "../id";

/** The prototype's G2 page: PRD 12.4 puts the decision on the run page as its Decision card. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/aidlc/requests/${await runId(params)}?from=decisions#decision`);
}
