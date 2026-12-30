import path from "node:path";
import { createTransport, type Transporter } from "nodemailer";
import { mailConfig } from "./config";
import { log } from "./log";

/** A picture inside the email, which its HTML names as `cid:<cid>`. */
export type MailImage = { cid: string; path: string };
/** `text` says everything `html` does: some people read only that. */
export type Mail = { to: string; subject: string; text: string; html?: string; images?: MailImage[] };

const outbox: Mail[] = [];

/** `rina@example.com` → `r***@example.com`: the only form of an address a log line carries. */
const masked = (to: string) => to.replace(/^(.)[^@]*/, "$1***");

/** An SMTP transport for `url` (smtp:// or smtps://, credentials in the URL) that gives up after 10 s at every step. */
export const smtpTransport = (url: string): Transporter =>
  createTransport({ url, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 10_000, dnsTimeout: 10_000 });

type Smtp = { transport: Transporter; from: string };
let smtp: Smtp | undefined;
const viaSmtp = (): Smtp => (smtp ??= { transport: smtpTransport(mailConfig().SMTP_URL!), from: mailConfig().MAIL_FROM! });

/**
 * Sends `m` from `via.from` (MAIL_FROM through SMTP_URL by default). Logs one line with the masked address and the
 * subject; a failure logs only the error's name and code, since SMTP errors and replies quote the address.
 */
export async function deliver(m: Mail, via: Smtp = viaSmtp()): Promise<void> {
  try {
    await submit(m, via);
  } catch (e) {
    log.error({ to: masked(m.to), subject: m.subject, err: { name: e instanceof Error ? e.name : typeof e, code: (e as { code?: unknown } | null)?.code } }, "mail failed");
  }
}

/**
 * Sends `m` without waiting (call it after the transaction commits). Transport `smtp`: `deliver`. Transport `log`: one
 * line with the masked address and the subject, never the text (it holds links with tokens); under NODE_ENV=test the
 * mail is also kept for `sentMail()`.
 */
export function sendMail(m: Mail): void {
  if (mailConfig().MAIL_TRANSPORT === "smtp") return void deliver(m);
  logOnly(m);
}
function logOnly(m: Mail): void {
  log.info({ to: masked(m.to), subject: m.subject }, "mail");
  if (mailConfig().NODE_ENV === "test") outbox.push(m);
}
async function submit(m: Mail, via: Smtp): Promise<void> {
  await via.transport.sendMail({ from: via.from, to: m.to, subject: m.subject, text: m.text, html: m.html,
    attachments: m.images?.map((x) => ({ ...x, filename: path.basename(x.path), contentDisposition: "inline" as const })) });
  log.info({ to: masked(m.to), subject: m.subject }, "mail");
}
/**
 * `sendMail` for a job that keeps the outcome (the notification emails): resolves once the server took it, else throws the
 * transport's error, which quotes the address: the caller stores its code only.
 */
export async function submitMail(m: Mail): Promise<void> {
  if (mailConfig().MAIL_TRANSPORT === "smtp") return submit(m, viaSmtp());
  logOnly(m);
}

/** Mails sent so far (tests only). */
export const sentMail = (): Mail[] => [...outbox];
export const clearMail = (): void => void outbox.splice(0);
