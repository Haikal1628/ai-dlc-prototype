import { notFound } from "next/navigation";

/** A request number from the URL: digits only, else the page does not exist. */
export async function requestId(params: Promise<{ id: string }>): Promise<number> {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  return Number(id);
}
