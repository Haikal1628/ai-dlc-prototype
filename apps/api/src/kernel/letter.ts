import path from "node:path";
import { BRAND } from "@starterkit/shared/brand";
import type { MailImage } from "./mailer";

/**
 * How an email looks (Alvien, 30 Dec 2026: friendly and playful, with a picture): a picture of the New Order office, a
 * warm heading, a few plain sentences, one button. Every email says the same as plain text. The pictures travel inside the
 * email: New Order may run on a computer the reader's mail program can't reach. Tables and inline styles, flat colours:
 * what mail programs show alike.
 */
export interface Letter {
  /** `team`: the agents at work. `gate`: the guard at the lift, for what stands still. `office`: the whole floor. */
  picture: "team" | "gate" | "office";
  heading: string;
  /** Sentences, one paragraph each. */
  text: string[];
  /** What it is about, in a box: words people wrote, already without links (`defuseLinks`). */
  about?: { title: string; where?: string };
  /** The email's only link. */
  button?: { label: string; url: string };
  /** The small print. */
  note: string;
}
const ALT = { team: "The New Order team at their desks", gate: "The guard at the office lift", office: "The New Order office" } as const;
const FILES = path.join(import.meta.dir, "mail");
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** "Hi Rina,": the first name only; "Hi there," when there is none. */
export const hello = (name?: string | null) => `Hi ${name?.trim().split(/\s+/)[0] || "there"},`;

export function writeLetter(to: string, l: Letter): { text: string; html: string; images: MailImage[] } {
  const about = l.about && [l.about.title, ...(l.about.where ? [`In ${l.about.where}`] : [])];
  const text = [to, l.heading + ".", ...l.text, ...(about ? [about.join("\n")] : []), ...(l.button ? [`${l.button.label}: ${l.button.url}`] : []), l.note].join("\n\n") + "\n";
  const p = (s: string) => `<p style="margin:0 0 12px;font-size:16px;line-height:25px;color:#4a5263">${escape(s)}</p>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(l.heading)}</title></head>
<body style="margin:0;padding:0;background:#f1f1f3">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f1f3"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;${FONT}">
<tr><td style="padding:0 4px 16px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td><img src="cid:mark" width="32" height="32" alt="" style="display:block;border-radius:9px"></td>
<td style="padding-left:10px;font-size:16px;font-weight:600;color:#16181d">${escape(BRAND.name)}</td></tr></table></td></tr>
<tr><td style="background:#ffffff;border:1px solid #dedee3;border-radius:20px;overflow:hidden">
<img src="cid:picture" width="560" alt="${ALT[l.picture]}" style="display:block;width:100%;height:auto;border-radius:19px 19px 0 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:28px 28px 30px">
<p style="margin:0 0 6px;font-size:16px;line-height:25px;color:#4a5263">${escape(to)}</p>
<h1 style="margin:0 0 14px;font-size:26px;line-height:33px;font-weight:700;color:#151518">${escape(l.heading)}</h1>
${l.text.map(p).join("\n")}
${about ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 6px"><tr><td style="background:#eeeef2;border-radius:12px;padding:14px 16px">
<div style="font-size:16px;line-height:23px;font-weight:600;color:#151518;word-break:break-word">${escape(about[0]!)}</div>${about[1] ? `
<div style="padding-top:2px;font-size:14px;line-height:20px;color:#636b7c">${escape(about[1])}</div>` : ""}</td></tr></table>` : ""}
${l.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr><td style="background:#18181b;border-radius:10px">
<a href="${escape(l.button.url)}" style="display:inline-block;padding:13px 22px;font-size:16px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none">${escape(l.button.label)}</a></td></tr></table>` : ""}
</td></tr></table></td></tr>
<tr><td style="padding:16px 4px 0;font-size:13px;line-height:20px;color:#636b7c">${escape(l.note)}</td></tr>
</table></td></tr></table></body></html>
`;
  return { text, html, images: [{ cid: "mark", path: path.join(FILES, "mark.png") }, { cid: "picture", path: path.join(FILES, `${l.picture}.jpg`) }] };
}
