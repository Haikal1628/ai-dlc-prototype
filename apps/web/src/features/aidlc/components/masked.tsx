"use client";
import { hiddenParts } from "../hidden-model";
import { useT } from "../i18n/lang";

/**
 * A line of an agent's output with what the engine hid named in words (Q26, TR-08): "hidden: secret or personal data",
 * or for a secret-looking file's content "hidden: the file's name looks like it holds secrets", with the reason as its title.
 * Text in React nodes only, never HTML (AGENTS §3).
 */
export function Masked({ line, file }: { line: string; file?: string }) {
  const t = useT();
  return hiddenParts(line, file).map((p, i) => "text" in p ? p.text : (
    <span key={i} data-slot="hidden" title={t(`ui.run.hidden.${p.hidden}.why`)} className="italic text-code-mute">[{t(`ui.run.hidden.${p.hidden}`)}]</span>
  ));
}
