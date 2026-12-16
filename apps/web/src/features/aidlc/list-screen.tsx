"use client";

import { useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { Input } from "@starterkit/ui/ui/input";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon } from "@starterkit/ui/ui/icons";
import { PATHS, active, sorted, waiting, type Req } from "./model";
import { useAidlc } from "./store";
import { Card, LinkBtn, PageHead } from "./ui";
import { ReqRow } from "./parts";

const FILTERS: [string, (r: Req) => boolean][] = [
  ["Semua", () => true],
  ["Menunggu Anda", waiting],
  ["Agent bekerja", (r) => active(r) && !waiting(r)],
  ["Selesai", (r) => !active(r)],
];

/** Every request in this browser, newest first: filter by where it is, search by number or words. */
export function ListScreen() {
  const { w } = useAidlc();
  const [f, setF] = useState(0);
  const [q, setQ] = useState("");
  const all = sorted(w);
  const term = q.trim().toLowerCase().replace(/^#/, "");
  const shown = all.filter(FILTERS[f]![1]).filter((r) => !term || String(r.id).startsWith(term) || `${r.title} ${r.text}`.toLowerCase().includes(term));
  return (
    <>
      <PageHead title="Requests" sub="Semua request yang Anda ajukan di browser ini, terbaru di atas."
        right={<LinkBtn kind="create" href={PATHS.new}><Icon icon={AddIcon} className="size-4" />Request baru</LinkBtn>} />
      {all.length === 0 ? (
        <Card title="Belum ada request" tone="neutral">
          <p className="text-body-sm text-dlc-ink-2">Request muncul di sini begitu Anda mengirimnya.</p>
          <div><LinkBtn kind="primary" href={PATHS.new}>Ajukan request pertama</LinkBtn></div>
        </Card>
      ) : (
        <Card title={FILTERS[f]![0] === "Semua" ? "Semua request" : FILTERS[f]![0]} sub={`${shown.length} dari ${all.length}`}>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Saring request" className="flex flex-wrap gap-2">
              {FILTERS.map(([l, fn], i) => (
                <button key={l} type="button" aria-pressed={f === i} onClick={() => setF(i)}
                  className={cn("h-8 cursor-pointer rounded-md border px-3 text-body-sm outline-none transition-colors duration-(--dur-fast) pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary",
                    f === i ? "border-line bg-raised text-fg" : "border-transparent text-fg-2 hover:bg-tray hover:text-fg")}>{l} · {all.filter(fn).length}</button>
              ))}
            </div>
            <label className="ml-auto w-full sm:w-64">
              <span className="sr-only">Cari request</span>
              <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nomor atau kata" />
            </label>
          </div>
          {shown.length ? <div className="flex flex-col gap-2">{shown.map((r) => <ReqRow key={r.id} r={r} />)}</div>
            : <p className="text-body-sm text-dlc-ink-2">Tidak ada request yang cocok. Ganti saringan atau kosongkan pencarian.</p>}
        </Card>
      )}
    </>
  );
}
