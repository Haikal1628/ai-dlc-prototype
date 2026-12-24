import { csvFileName } from "@starterkit/ui/lib/csv";

/** A CSV attachment `<prefix>-<date in the app time zone>.csv`, never cached. */
export const csvResponse = (prefix: string, text: string): Response =>
  new Response(text, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFileName(prefix, Date.now())}"`,
      "Cache-Control": "no-store",
    },
  });
