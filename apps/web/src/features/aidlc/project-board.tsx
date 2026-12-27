"use client";

import Link from "next/link";
import { useRef, useState, type RefObject } from "react";
import { InteractiveCard, Panel, Toolbar } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { RequestWhere } from "./components/request-where";
import { useCardMoves, type CardPlaces } from "./board-moves";
import { useNow } from "./store";
import { useT } from "./i18n/lang";
import { whereWords } from "./plain-words";
import { BOARD, type BoardColumn } from "./project-page";
import { runHref } from "./project-runs";
import { useAidlcBoardColumn, useAidlcLive } from "./use-aidlc";
import { listError } from "./lists-model";

/**
 * The board (PRD 0.37): seven plain columns, each its own paged read (15 a page). The work moves the cards; they open the
 * request and can't be dragged. It follows the project while it is open, and a card glides to the column its request
 * went to (U13). Finished requests are in the table.
 */
export function RunBoard({ space, projectId, toggle }: { space: string; projectId: string; toggle: React.ReactNode }) {
  const t = useT();
  const places = useRef<CardPlaces>(new Map());
  useAidlcLive(space);
  return (
    <Panel size="roomy" title={t("preq.title")} description={t("board.ended")} toolbar={<Toolbar end={toggle}>{null}</Toolbar>}>
      <div className="scroll-quiet overflow-x-auto">
        <ol aria-label={t("runs.board")} className="relative grid min-w-256 grid-cols-8 gap-2">
          {BOARD.map((c) => <BoardLane key={c.id} projectId={projectId} column={c} places={places} />)}
        </ol>
      </div>
    </Panel>
  );
}

function BoardLane({ projectId, column, places }: { projectId: string; column: BoardColumn; places: RefObject<CardPlaces> }) {
  const t = useT();
  const [page, setPage] = useState(1);
  const q = useAidlcBoardColumn(projectId, column.stages, page);
  const title = t(`board.col.${column.id}`);
  const now = useNow();
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.pageSize)) : 1;
  const headingId = `board-${column.id}`;
  const loading = useDelayedFlag(!q.data && !q.error);
  const lane = useRef<HTMLLIElement>(null);
  useCardMoves(places, column.id, lane);
  return (
    <li ref={lane} aria-labelledby={headingId} className="grid min-h-[60dvh] min-w-0 content-start gap-2 rounded-lg border border-line p-1.5">
      <h3 id={headingId} className="m-0 flex min-h-[2lh] items-baseline justify-between gap-1 px-1 text-label text-fg">
        {title}{q.data && <span className="text-caption text-fg-3 tabular-nums">{q.data.totalCapped ? `${q.data.total}+` : q.data.total}</span>}
      </h3>
      {q.error && !q.data ? (
        <LaneError e={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        loading ? <Skeleton aria-busy="true" className="h-24 rounded-md" /> : <div className="h-24" />
      ) : q.data.items.length === 0 ? (
        <p className="m-0 px-1 py-2 text-body-sm text-fg-3">{t("board.empty")}</p>
      ) : (
        <ul className="grid gap-2" aria-busy={q.isPlaceholderData || undefined}>
          {q.data.items.map((r) => (
            <li key={r.id} data-run={r.id}>
              <InteractiveCard asChild className="gap-1 p-2.5">
                <Link href={runHref(r.id)}>
                  <span className="line-clamp-3 text-body-sm font-medium text-fg">{r.title}</span>
                  {/* Less text (PRD 0.57): who it waits on and a clock; the column names the step, the sentence is read aloud. */}
                  <RequestWhere sentence={whereWords(t, r)} you={r.waitingFor?.you ?? false} names={r.waitingFor?.names ?? []} updatedAt={Date.parse(r.updatedAt)} now={now} />
                </Link>
              </InteractiveCard>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between gap-1 px-1">
          <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{t("board.prev")}</Button>
          <span className="text-caption text-fg-3 tabular-nums">{t("board.page", { page, pages })}</span>
          <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>{t("board.next")}</Button>
        </div>
      )}
    </li>
  );
}

/** A lane that couldn't load (U14): the list's words, narrowed to the lane, with Try again. */
function LaneError({ e, onRetry }: { e: unknown; onRetry: () => void }) {
  const t = useT();
  const { title, cause } = listError(t, e, t("board.failed"), onRetry);
  return (
    <div role="alert" className="grid justify-items-start gap-2 p-1">
      <p className="m-0 grid gap-0.5 text-body-sm text-fg"><span className="font-medium">{title}</span><span className="text-caption text-fg-3">{cause}</span></p>
      <Button size="sm" variant="secondary" onClick={onRetry}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
    </div>
  );
}
