"use client";

import { Panel } from "@starterkit/ui/ds";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { CheckIcon, KeyIcon, SuccessIcon, UsersIcon } from "@starterkit/ui/ui/icons";
import { PageHeader } from "@/components/shell/page-header";
import { useT } from "../i18n/lang";
import { MATRIX_ROLES, type MatrixCell, type MatrixRole, roleMatrix } from "./roles-model";
import { PeopleTabs } from "./people-tabs";

const ROLE_NAME = { admin: "projectRole.Admin", owner: "projectRole.Owner", member: "projectRole.Member" } as const satisfies Record<MatrixRole, string>;

/** A cell: a check or a dash with its word for screen readers; a cell that depends on a Member's permission in words. */
function Cell({ cell }: { cell: MatrixCell }) {
  const t = useT();
  if (cell === "yes") return <span className="inline-grid size-6 place-items-center rounded-full bg-healthy-soft text-healthy-ink"><Icon icon={CheckIcon} className="size-4" /><span className="sr-only">{t("members.yes")}</span></span>;
  if (cell === "no") return <span className="text-body-sm text-fg-3"><span aria-hidden="true">-</span><span className="sr-only">{t("members.no")}</span></span>;
  return <span className="text-body-sm text-fg-2">{t(cell === "whenAllowed" ? "admin.roles.whenAllowed" : "admin.roles.ownWhenAllowed")}</span>;
}

/** One of the two rules under the matrix: a plain card with its icon, no badge. */
function Rule({ icon, title, text }: { icon: IconData; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-line bg-card p-4 shadow-xs">
      <Icon icon={icon} className="mt-0.5 size-5 shrink-0 text-fg-2" />
      <p className="m-0 grid gap-0.5 text-body-sm text-fg-2"><span className="font-medium text-fg">{title}</span>{text}</p>
    </div>
  );
}

/**
 * People and access / Roles (F-B3, mockup people-and-access): the three roles and what each may do, read only. The cells
 * come from the rules the app applies (roles-model.ts); project roles are given in each project's Members tab. The Admin
 * column is the global role Admin: a Superadmin opens these pages but decides only through a project role (the line under it).
 */
export function RolesScreen() {
  const t = useT();
  return (
    <div className="grid gap-section">
      <PageHeader title={t("admin.people.title")} />
      <div className="grid gap-4">
        <p className="m-0 text-body text-fg-2">{t("admin.roles.lead")}</p>
        <PeopleTabs current="roles" />
      </div>
      <Panel flush icon={KeyIcon} title={t("admin.roles.matrix")} footnote={<span className="grid gap-1"><span>{t("admin.roles.note", { a: t("members.col.canRequest"), b: t("members.col.canApproveOwn") })}</span><span>{t("admin.roles.superadmin")}</span></span>}>
        <div className="scroll-quiet overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">{t("admin.roles.matrix")}</caption>
            <thead>
              <tr className="bg-tray">
                <th scope="col" className="px-4 py-2 text-body-sm font-normal text-fg-2">{t("admin.roles.col.action")}</th>
                {MATRIX_ROLES.map((r) => (
                  <th key={r} scope="col" className="px-4 py-2 text-center font-normal">
                    <span className="grid"><span className="text-body-sm font-medium text-fg">{t(ROLE_NAME[r])}</span><span className="text-caption text-fg-3">{t(`admin.roles.scope.${r}`)}</span></span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {roleMatrix().map(({ row, cells }) => (
                <tr key={row} className="border-t border-line">
                  <th scope="row" className="px-4 py-3 text-body font-normal text-fg">{t(`admin.roles.row.${row}`)}</th>
                  {MATRIX_ROLES.map((r) => <td key={r} className="px-4 py-3 text-center"><Cell cell={cells[r]} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="grid gap-4 xl:grid-cols-2">
        <Rule icon={SuccessIcon} title={t("admin.roles.rule.people.title")} text={t("admin.roles.rule.people.text")} />
        <Rule icon={UsersIcon} title={t("admin.roles.rule.owner.title")} text={t("admin.roles.rule.owner.text")} />
      </div>
    </div>
  );
}
