import { notFound } from "next/navigation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A run id from the URL: a UUID (PRD 12.4, the run page's address), else the page does not exist. */
export async function runId(params: Promise<{ id: string }>): Promise<string> {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return id.toLowerCase();
}
