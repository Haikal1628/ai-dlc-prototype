"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { AdminPersonDto } from "@starterkit/shared/contracts/aidlc-admin";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { api, errorText, retryUnlessNotFound } from "@/lib/client/api";
import { aidlcAdminPerson } from "@/lib/shared/queries";

/** The users pages stay English (below /users), so these words are the page's, not the AI-DLC dictionary's. */
const WORDS = {
  given: "Product Owner and Member are given in each project's Members tab.",
  none: "Not in a project yet.",
  failed: "Couldn't load their projects.",
  retry: "Retry",
  owner: "Product Owner",
  member: "Member",
} as const;

/** The person's row as the People list has it (app role, projects, creator), for an app Admin. */
function useAdminPerson(userId: string) {
  const def = aidlcAdminPerson(userId);
  return useQuery({ queryKey: def.key, queryFn: ({ signal }) => api<AdminPersonDto>(def.url, { signal }), retry: retryUnlessNotFound });
}

/** Each project the person is in, linked to its Members tab, with their role there. */
function ProjectLinks({ projects }: { projects: AdminPersonDto["projects"] }) {
  if (!projects.length) return <span className="text-body-sm text-fg-3">{WORDS.none}</span>;
  return (
    <ul className="m-0 grid list-none gap-1 p-0">
      {projects.map((x) => (
        <li key={x.id} className="text-body-sm text-fg">
          <Link href={`/aidlc/projects/${encodeURIComponent(x.id)}?tab=members`}
            className="font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-primary">{x.name}</Link>
          <span className="text-fg-3"> · {x.role === "owner" ? WORDS.owner : WORDS.member}</span>
        </li>
      ))}
    </ul>
  );
}

/** One person's projects in its five states (loading, error with retry, none, list): the user's page and Edit user. */
export function PersonProjectList({ userId }: { userId: string }) {
  const q = useAdminPerson(userId);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  if (q.error && !q.data) {
    return (
      <span role="alert" className="flex flex-wrap items-center gap-2 text-body-sm text-fg-2">
        {WORDS.failed} {errorText(q.error)}
        <Button type="button" size="sm" variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{WORDS.retry}</Button>
      </span>
    );
  }
  if (!q.data) return <div aria-busy={skeleton} className="h-5">{skeleton && <Skeleton className="h-5 w-48" />}</div>;
  return <ProjectLinks projects={q.data.projects} />;
}

/**
 * The product's user form, under Access (PRD decision 31): project roles are given in each project, not here; when
 * editing, the person's projects as links.
 */
export function PersonProjects({ userId }: { userId?: string }) {
  return (
    <div className="grid gap-2">
      <p className="m-0 text-caption text-fg-3">{WORDS.given}</p>
      {userId && <PersonProjectList userId={userId} />}
    </div>
  );
}
