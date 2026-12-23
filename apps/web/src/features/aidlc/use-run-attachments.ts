import { useQuery } from "@tanstack/react-query";
import type { AidlcAttachmentDto } from "@starterkit/shared/contracts/aidlc";
import { aidlcRunAttachments } from "@/lib/shared/queries";
import { api } from "@/lib/client/api";

/** A run's attached files (F-A7) for its Files tab; loaded with the tab, never with the run page. */
export function useRunAttachments(space: string, id: string) {
  const { key, url } = aidlcRunAttachments(space, id);
  return useQuery({ queryKey: key, queryFn: () => api<{ items: AidlcAttachmentDto[] }>(url), staleTime: 60_000 });
}
