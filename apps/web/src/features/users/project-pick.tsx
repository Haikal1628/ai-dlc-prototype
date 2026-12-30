"use client";

import { useQuery } from "@tanstack/react-query";
import type { AidlcSpaceRole } from "@starterkit/shared/aidlc/space-roles";
import type { AidlcHomeDto } from "@starterkit/shared/contracts/aidlc";
import { Field, RadioGroup } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { Select } from "@starterkit/ui/ui/select";
import { useScreenT } from "@/components/screen-words";
import { api, errorText } from "@/lib/client/api";
import { aidlcHome } from "@/lib/shared/queries";
import { USER_FORM_WORDS } from "@/lib/shared/words/user-words";

/** The project a new person joins at once, and their role there. */
export interface ProjectJoin { space: string; name: string; role: AidlcSpaceRole }

/** Only projects whose members the viewer may change: they are its Admin or Product Owner, and it is not archived. */
export const joinable = (projects: AidlcHomeDto["projects"]) =>
  projects.filter((p) => !p.archived && (p.roles.includes("Admin") || p.roles.includes("Owner")));

/**
 * The product's New user form, under Access (PRD 1.41): the project the person joins and their role there, so an
 * invitation is one step. Optional; a Member until the viewer says Product Owner.
 */
export function ProjectPick({ value, onChange }: { value: ProjectJoin | null; onChange: (v: ProjectJoin | null) => void }) {
  const t = useScreenT(USER_FORM_WORDS);
  const { key, url } = aidlcHome();
  const q = useQuery({ queryKey: key, queryFn: () => api<AidlcHomeDto>(url) });
  const projects = joinable(q.data?.projects ?? []);
  if (q.error && !q.data) {
    return (
      <span role="alert" className="flex flex-wrap items-center gap-2 text-body-sm text-fg-2">
        {t("form.projectFailed")} {errorText(q.error)}
        <Button type="button" size="sm" variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("form.retry")}</Button>
      </span>
    );
  }
  if (q.data && !projects.length) return <p className="m-0 text-caption text-fg-3">{t("form.projectEmpty")}</p>;
  return (
    <div className="grid gap-4">
      <Field id="u-project" label={t("form.project")} note={t("form.projectText")}>
        <Select id="u-project" className="w-full" disabled={!q.data} value={value?.space ?? ""}
          onChange={(e) => {
            const p = projects.find((x) => x.spaceId === e.target.value);
            onChange(p ? { space: p.spaceId, name: p.name, role: value?.role ?? "aidlc_member" } : null);
          }}>
          <option value="">{t("form.projectNone")}</option>
          {projects.map((p) => <option key={p.id} value={p.spaceId}>{p.name}</option>)}
        </Select>
      </Field>
      {value && (
        <RadioGroup<AidlcSpaceRole> name="u-project-role" legend={t("form.projectRole", { project: value.name })} value={value.role} onChange={(role) => onChange({ ...value, role })}
          options={[
            { value: "aidlc_member", label: t("form.roleMember"), description: t("form.roleMemberText") },
            { value: "aidlc_owner", label: t("form.roleOwner"), description: t("form.roleOwnerText") },
          ]} />
      )}
    </div>
  );
}
