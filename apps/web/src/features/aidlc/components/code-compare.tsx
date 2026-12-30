"use client";
import { useMemo, useState } from "react";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { Panel, Segmented } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { CodeIcon } from "@starterkit/ui/ui/icons";
import { countOf, fixesIn, isNew, oneColumn, pairsOf, type Side } from "../code-model";
import type { Change } from "../detail-model";
import { codeTokens, langOf, type CodeKind } from "../code-tokens";
import { useT } from "../i18n/lang";
import { Masked } from "./masked";

const INK: Record<CodeKind, string> = { keyword: "text-code-pink", fn: "text-code-cyan", string: "text-code-mint", comment: "text-code-mute italic", plain: "" };
function Line({ s, file }: { s: Side | null; file: string }) {
  // The other side has a line here and this one has none.
  if (!s) return <span aria-hidden="true" className="block min-h-5 bg-code-surface" />;
  const lang = langOf(file);
  return (
    <span data-line={s.kind} className={cn("grid grid-cols-[2.75rem_1rem_minmax(0,1fr)] border-l-2 pr-3", s.kind === "del" ? "border-code-red bg-code-del" : s.kind === "add" ? "border-code-mint bg-code-add" : "border-transparent")}>
      <span className={cn("pr-2 text-right tabular select-none", s.kind === "ctx" ? "text-code-mute" : "text-code-ink")}>{s.no}</span>
      <span aria-hidden="true" className={cn("select-none", s.kind === "add" ? "text-code-mint" : "text-code-red")}>{s.kind === "add" ? "+" : s.kind === "del" ? "\u2212" : ""}</span>
      <span className="whitespace-pre-wrap [overflow-wrap:anywhere]"><Masked line={s.text} render={(x) => codeTokens(x, lang).map((k, i) => (k.kind === "plain" ? k.text : <span key={i} className={INK[k.kind]}>{k.text}</span>))} /></span>
    </span>
  );
}
const HEAD = "m-0 border-b border-code-sep px-4 py-2 font-sans text-caption text-code-mute", QUIET = "m-0 px-4 py-1.5 font-sans text-caption text-code-mute";
const Lines = ({ n }: { n: { added: number; removed: number } | null }) => n && <span className="shrink-0 tabular"><span className="text-healthy-ink">+{n.added}</span> <span className="text-down-ink">{"\u2212"}{n.removed}</span></span>;

/**
 * The code before and after (K-3), for every request: the changed files on the left, the chosen one's two sides level on
 * the right. From the run's log only, already redacted there; a file whose change is not kept says so.
 */
export function CodeBody({ changes, fixes, look }: { changes: readonly Change[]; fixes?: RunState["fixes"]; look: "two" | "one" }) {
  const t = useT();
  const [picked, setPicked] = useState<string | null>(null);
  const c = changes.find((x) => x.path === picked) ?? changes.find((x) => x.patch) ?? changes[0]!;
  const rows = useMemo(() => pairsOf(c.patch ?? ""), [c.patch]), fresh = !!c.patch && isNew(c.patch), titles = fixesIn(fixes, c.path);
  const note = (s: string) => (s.startsWith("cut at ") ? t("code.cut") : s);
  return (
    <div className="grid grid-cols-[15rem_minmax(0,1fr)] gap-4">
      <ul aria-label={t("code.files")} className="scroll-quiet m-0 grid max-h-160 list-none content-start gap-0.5 overflow-auto p-0">
        {changes.map((x) => {
          const on = x === c, cut = x.path.lastIndexOf("/");
          return (
            <li key={x.path}>
              <button type="button" aria-pressed={on} title={x.path} onClick={() => setPicked(x.path)}
                className={cn("grid w-full cursor-pointer gap-0.5 rounded-md px-3 py-2 text-left outline-none hover:bg-tray focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-primary", on && "bg-tray")}>
                <span className={cn("truncate text-body-sm", on ? "font-semibold text-fg" : "text-fg-2")}>{x.path.slice(cut + 1)}</span>
                <span className="flex justify-between gap-2 text-caption text-fg-3"><span className="truncate">{cut > 0 ? x.path.slice(0, cut) : t("code.root")}</span><Lines n={countOf(x)} /></span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="grid min-w-0 content-start gap-3">
        {titles.length > 0 && <p className="m-0 text-body-sm text-fg">{t("code.fixes", { titles: titles.join(", ") })}</p>}
        <div className="overflow-hidden rounded-xl bg-code-panel text-code-ink ring-1 ring-code-sep">
          <div className="flex min-w-0 items-center gap-2 border-b border-code-sep px-4 py-2 text-body-sm"><Icon icon={CodeIcon} size={16} className="size-4 shrink-0 text-code-mute" /><span className="truncate font-mono">{c.path}</span>{fresh && <span className="shrink-0 text-caption text-code-mute">{t("code.new")}</span>}</div>
          {!c.patch ? <p className="m-0 px-4 py-8 text-center text-body-sm text-code-mute">{t("code.none")}</p>
            : <div className="scroll-quiet max-h-160 overflow-auto font-mono text-body-sm">
              {look === "two" && !fresh ? (
                <div className="relative grid grid-cols-2 pb-2">
                  <span aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px bg-code-sep" />
                  <p className={HEAD}>{t("code.before")}</p><p className={HEAD}>{t("code.after")}</p>
                  {rows.map((p, i) => "l" in p ? [<Line key={`${i}l`} s={p.l} file={c.path} />, <Line key={`${i}r`} s={p.r} file={c.path} />]
                    : <p key={i} className={cn(QUIET, "col-span-2")}>{"at" in p ? t("code.from", { n: p.at }) : note(p.note)}</p>)}
                </div>
              ) : (
                <div className="py-2">{oneColumn(rows).map((s, i) => "kind" in s ? <Line key={i} s={s} file={c.path} /> : <p key={i} className={QUIET}>{"at" in s ? t("code.from", { n: s.at }) : note(s.note)}</p>)}</div>
              )}
            </div>}
        </div>
      </div>
    </div>
  );
}
export function CodeLook({ look, onLook }: { look: "two" | "one"; onLook: (l: "two" | "one") => void }) {
  const t = useT();
  return <Segmented label={t("code.look")} value={look} onChange={onLook} options={[{ value: "two", label: t("code.two") }, { value: "one", label: t("code.one") }]} />;
}
/** The card on the request page, where the final approval is asked for and once the change is in. */
export default function CodeCompare({ changes, fixes }: { changes: readonly Change[]; fixes?: RunState["fixes"] }) {
  const t = useT(), [look, setLook] = useState<"two" | "one">("two");
  const n = changes.map(countOf), all = n.every((x) => x !== null);
  return (
    <Panel title={t("code.title")} size="roomy" actions={<CodeLook look={look} onLook={setLook} />}
      description={all ? t("code.sum", { n: changes.length, added: n.reduce((a, x) => a + x!.added, 0), removed: n.reduce((a, x) => a + x!.removed, 0) }) : undefined}>
      <CodeBody changes={changes} fixes={fixes} look={look} />
    </Panel>
  );
}
