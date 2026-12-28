// A request's attachments through the API (F-A7, design rulings of 23 Dec 2026): one raw file per POST to the exact path,
// 10 MB counted while read, its name in X-Attachment-Name; the guard before a byte is read; staged for its uploader in its
// own space for 24 hours, 20 at most; attached when the request is sent; downloaded by the run's members only.
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { existsSync, mkdirSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { createApp } from "../../../../app";
import { db } from "../../../../kernel/db";
import { spaces, withSpace } from "../../../spaces";
import { attachmentsRoot, purgeAttachments, runAttachments } from "../../attachments";
import { aidlcAttachments, aidlcProjects, aidlcRuns } from "../../schema";
import { call } from "../../../../../test/helpers/app";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
const app = createApp();
const PDF = new TextEncoder().encode("%PDF-1.7\nfictional spec\n");
const at = () => ({ spaceIds: [f.spaceId], userId: null });
const url = () => `${f.base}/attachments`;
/** One raw upload; `stream` sends it without Content-Length. */
function upload(token: string | null, bytes: Uint8Array, name: string | null = "Spec v2.pdf", o: { path?: string; stream?: boolean; method?: string } = {}) {
  const headers: Record<string, string> = { "X-Internal-Token": process.env.INTERNAL_API_TOKEN!, "Content-Type": "application/octet-stream" };
  // What a browser sends with a whole body (a Request built here carries none).
  if (!o.stream) headers["Content-Length"] = String(bytes.length);
  if (token) headers.Authorization = `Bearer ${token}`;
  if (name !== null) headers["X-Attachment-Name"] = encodeURIComponent(name);
  const body = o.stream ? new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 65_536) c.enqueue(bytes.subarray(i, i + 65_536)); c.close(); } }) : bytes;
  return app.handle(new Request(`http://localhost${o.path ?? url()}`, { method: o.method ?? "POST", headers, body, ...(o.stream ? { duplex: "half" } : {}) } as RequestInit));
}
const staged = async () => withSpace(at(), (tx) => tx.select().from(aidlcAttachments).where(eq(aidlcAttachments.spaceId, f.spaceId)));
const fileOf = (id: string) => path.join(attachmentsRoot(), f.spaceId, id);
const files = () => (existsSync(path.join(attachmentsRoot(), f.spaceId)) ? readdirSync(path.join(attachmentsRoot(), f.spaceId)) : []);
/** A minimal Word file with one paragraph. */
function docx(text: string): Uint8Array {
  const xml = Buffer.from(`<w:document xmlns:w="x"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`);
  const data = deflateRawSync(xml), n = Buffer.from("word/document.xml");
  const local = Buffer.alloc(30), c = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(xml.length, 22); local.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(xml.length, 24); c.writeUInt16LE(n.length, 28);
  const cdAt = 30 + n.length + data.length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(cdAt, 16);
  return new Uint8Array(Buffer.concat([local, n, data, c, n, end]));
}

beforeEach(async () => {
  f = await aidlcFixture();
  await withSpace(at(), (tx) => tx.insert(aidlcProjects).values({ id: Bun.randomUUIDv7(), spaceId: f.spaceId, name: "Tasks app", repoPath: "aidlc-attach-tests/none" }));
});
afterEach(() => rmSync(path.join(attachmentsRoot(), f.spaceId), { recursive: true, force: true }));

describe("uploading a file", () => {
  it("a member who may send requests stages a PDF: its cleaned name, kind, size; the bytes on disk, the row its own", async () => {
    const r = await upload(f.token.rina, PDF, "C:/docs/Spec v2.pdf");
    expect(r.status).toBe(201);
    const a = (await r.json()) as { id: string; name: string; kind: string; size: number };
    expect(a).toMatchObject({ name: "Spec v2.pdf", kind: "pdf", size: PDF.length });
    const [row] = await staged();
    expect(row).toMatchObject({ id: a.id, uploadedBy: f.ids.rina, runId: null });
    expect(files()).toEqual([a.id]);
  });

  it("a Word file gets its text beside it; one that can't be read is refused and leaves nothing", async () => {
    const r = await upload(f.token.rina, docx("The brief"), "Brief.docx");
    expect(r.status).toBe(201);
    const { id } = (await r.json()) as { id: string };
    expect(files().sort()).toEqual([id, `${id}.md`].sort());
    const bad = await upload(f.token.rina, new TextEncoder().encode("PK\u0003\u0004 not a zip"), "Broken.docx");
    expect(bad.status).toBe(400);
    expect(files()).toHaveLength(2);
  });

  it("refused in words, nothing kept: no name, a type not allowed, a name with nothing left, bytes that aren't the kind, an empty file", async () => {
    for (const [bytes, name] of [[PDF, null], [PDF, "run.exe"], [PDF, "...pdf"], [new TextEncoder().encode("MZ program"), "fake.pdf"], [new Uint8Array(0), "empty.pdf"]] as const) {
      const r = await upload(f.token.rina, bytes, name);
      expect([name, r.status]).toEqual([name, 400]);
      expect(((await r.json()) as { error: { code: string } }).error.code).toBe("bad_request");
    }
    expect(await staged()).toHaveLength(0);
    expect(files()).toHaveLength(0);
  });

  it("10 MB + 1 byte is 400 with and without Content-Length, and the partial file is removed; exactly 10 MB is taken", async () => {
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    big.set(PDF);
    expect((await upload(f.token.rina, big)).status).toBe(400);
    expect((await upload(f.token.rina, big, "Spec v2.pdf", { stream: true })).status).toBe(400);
    expect(files()).toHaveLength(0);
    expect((await upload(f.token.rina, big.subarray(0, 10 * 1024 * 1024), "Spec v2.pdf", { stream: true })).status).toBe(201);
  });

  it("no session is 401, a member who may not send requests or a member of another space is 403, and nothing is written", async () => {
    expect((await upload(null, PDF)).status).toBe(401);
    expect((await upload(f.token.obi, PDF)).status).toBe(403);
    expect((await upload(f.superadmin, PDF, "Spec v2.pdf", { path: `/v1/spaces/${f.otherSpaceId}/aidlc/attachments` })).status).not.toBe(201);
    expect(files()).toHaveLength(0);
    expect(await staged()).toHaveLength(0);
  });

  it("near-miss paths keep the 64 KB limit: a trailing slash, a query, an encoded segment, another method", async () => {
    const big = new Uint8Array(70 * 1024);
    big.set(PDF);
    const near = [{ path: `${url()}/` }, { path: `${url()}?x=1` }, { path: `${f.base}/attachment%73` }, { method: "PUT" }];
    for (const o of near) expect([o, (await upload(f.token.rina, big, "Spec v2.pdf", o)).status]).toEqual([o, 400]);
    // A body without Content-Length on a near miss is never read as an upload: no route takes it.
    expect((await upload(f.token.rina, big, "Spec v2.pdf", { path: `${url()}/`, stream: true })).status).toBe(404);
    expect(files()).toHaveLength(0);
    // The exact path takes the same 70 KB.
    expect((await upload(f.token.rina, big)).status).toBe(201);
  });

  it("20 waiting per person: the 21st is refused until one is removed", async () => {
    for (let i = 0; i < 20; i++) expect((await upload(f.token.rina, PDF, `s${i}.pdf`)).status).toBe(201);
    const r = await upload(f.token.rina, PDF, "s20.pdf");
    expect(r.status).toBe(409);
    expect((await upload(f.token.dimas, PDF, "other.pdf")).status).toBe(201);
    const [first] = (await staged()).filter((x) => x.uploadedBy === f.ids.rina);
    expect((await call("DELETE", `${url()}/${first!.id}`, { token: f.token.rina })).status).toBe(200);
    expect((await upload(f.token.rina, PDF, "s20.pdf")).status).toBe(201);
  });

  it("uploads at the same moment never pass 20 together (blind review, 23 Dec 2026)", async () => {
    for (let i = 0; i < 18; i++) expect((await upload(f.token.rina, PDF, `s${i}.pdf`)).status).toBe(201);
    const codes = await Promise.all(Array.from({ length: 6 }, (_, i) => upload(f.token.rina, PDF, `p${i}.pdf`).then((r) => r.status)));
    expect(codes.filter((c) => c === 201)).toHaveLength(2);
    expect((await staged()).filter((x) => x.uploadedBy === f.ids.rina)).toHaveLength(20);
  });
});

describe("removing, attaching, downloading and the purge", () => {
  it("only its uploader removes a staged file, and the bytes go with it", async () => {
    const { id } = (await (await upload(f.token.rina, PDF)).json()) as { id: string };
    expect((await call("DELETE", `${url()}/${id}`, { token: f.token.dimas })).status).toBe(404);
    expect((await call("DELETE", `${url()}/${id}`, { token: f.token.rina })).status).toBe(200);
    expect(files()).toHaveLength(0);
  });

  it("sent with a request: attached to its run, copied to the run's files; someone else's file or one from another space is refused", async () => {
    const { id } = (await (await upload(f.token.rina, PDF)).json()) as { id: string };
    const { id: theirs } = (await (await upload(f.token.dimas, PDF, "Theirs.pdf")).json()) as { id: string };
    const text = "The greeting label has a typo that users notice.";
    const refused = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "Fix the greeting", text, attachments: [id, theirs] } });
    expect(refused.status).toBe(400);
    const sent = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "Fix the greeting", text, attachments: [id] } });
    expect(sent.status).toBe(201);
    const [run] = await withSpace(at(), (tx) => tx.select().from(aidlcRuns).where(eq(aidlcRuns.spaceId, f.spaceId)));
    const [row] = await withSpace(at(), (tx) => tx.select().from(aidlcAttachments).where(and(eq(aidlcAttachments.id, id))));
    expect(row!.runId).toBe(run!.id);
    expect((await runAttachments(db, f.spaceId, run!.id)).files.map((x) => x.name)).toEqual(["Spec v2.pdf"]);
    // Once attached, it is no longer the uploader's to remove.
    expect((await call("DELETE", `${url()}/${id}`, { token: f.token.rina })).status).toBe(404);
    // A member who can see the run downloads it; someone who can't, can't.
    // The run's files, for its Files tab: name, kind and size; nobody outside the space sees them.
    const list = await call("GET", `${f.base}/runs/${run!.id}/attachments`, { token: f.token.owen });
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ items: [{ id, name: "Spec v2.pdf", kind: "pdf", size: PDF.length }] });
    expect((await call("GET", `${f.base}/runs/${run!.id}/attachments`, { token: f.token.mira })).status).toBe(403);
    expect((await call("GET", `${f.base}/runs/${Bun.randomUUIDv7()}/attachments`, { token: f.token.owen })).status).toBe(404);
    const dl = await call("GET", `${f.base}/runs/${run!.id}/attachments/${id}`, { token: f.token.owen });
    expect(dl.status).toBe(200);
    expect(dl.headers.get("content-disposition")).toContain("Spec v2.pdf");
    expect(new Uint8Array(await dl.arrayBuffer())).toEqual(PDF);
    expect((await call("GET", `${f.base}/runs/${run!.id}/attachments/${id}`, { token: f.token.mira })).status).toBe(403);
  });

  it("an archived project still opens the files its requests came with; nothing is added or removed", async () => {
    const { id } = (await (await upload(f.token.rina, PDF)).json()) as { id: string };
    const { id: waiting } = (await (await upload(f.token.rina, PDF, "Later.pdf")).json()) as { id: string };
    expect((await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "Fix the greeting", text: "The greeting label has a typo that users notice.", attachments: [id] } })).status).toBe(201);
    const [run] = await withSpace(at(), (tx) => tx.select().from(aidlcRuns).where(eq(aidlcRuns.spaceId, f.spaceId)));
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    const list = await call("GET", `${f.base}/runs/${run!.id}/attachments`, { token: f.token.dimas });
    expect([list.status, ((await list.json()) as { items?: { id: string }[] }).items?.map((x) => x.id)]).toEqual([200, [id]]);
    const dl = await call("GET", `${f.base}/runs/${run!.id}/attachments/${id}`, { token: f.token.dimas });
    expect([dl.status, new Uint8Array(await dl.arrayBuffer())]).toEqual([200, PDF]);
    expect((await call("GET", `${f.base}/runs/${run!.id}/attachments/${id}`, { token: f.token.mira })).status).toBe(403);
    expect((await upload(f.token.rina, PDF)).status).toBe(409);
    expect((await call("DELETE", `${url()}/${waiting}`, { token: f.token.rina })).status).toBe(409);
  });

  it("a file staged longer than 24 hours is purged with its bytes; an attached one stays", async () => {
    const { id } = (await (await upload(f.token.rina, PDF)).json()) as { id: string };
    expect(await purgeAttachments(db, Date.now() + 23 * 3_600_000)).toBe(0);
    expect(await purgeAttachments(db, Date.now() + 25 * 3_600_000)).toBe(1);
    expect(files()).toHaveLength(0);
    expect((await staged()).map((x) => x.id)).not.toContain(id);
  });
});

describe("files on disk without a row (design review 6, 23 Dec 2026)", () => {
  it("the purge removes files older than 24 hours that no row names, in any space's folder, a gone space's too; newer ones and attached ones stay", async () => {
    const { id } = (await (await upload(f.token.rina, PDF)).json()) as { id: string };
    const old = (Date.now() - 25 * 3_600_000) / 1000;
    const gone = path.join(attachmentsRoot(), Bun.randomUUIDv7());
    mkdirSync(gone, { recursive: true });
    const orphans = [path.join(attachmentsRoot(), f.spaceId, Bun.randomUUIDv7()), path.join(gone, Bun.randomUUIDv7()), path.join(gone, `${Bun.randomUUIDv7()}.md`)];
    for (const o of orphans) { writeFileSync(o, "personal data"); utimesSync(o, old, old); }
    const fresh = path.join(attachmentsRoot(), f.spaceId, Bun.randomUUIDv7());
    writeFileSync(fresh, "just uploaded");
    utimesSync(fileOf(id), old, old); // a staged file with its row: its row decides, not its file's age
    await purgeAttachments(db, Date.now());
    for (const o of orphans) expect([o, existsSync(o)]).toEqual([o, false]);
    expect(existsSync(gone)).toBe(false);
    expect(existsSync(fresh)).toBe(true);
    expect(existsSync(fileOf(id))).toBe(true);
    rmSync(fresh);
  });

  it("each database has its own folder: the purge never touches another database's files, nor a name it did not write (design review, 23 Dec 2026)", async () => {
    const root = attachmentsRoot();
    expect(path.basename(root)).toBe(new URL(process.env.DATABASE_URL!).pathname.slice(1));
    const old = (Date.now() - 25 * 3_600_000) / 1000;
    const other = path.join(path.dirname(root), "someone_elses_db", Bun.randomUUIDv7());
    mkdirSync(other, { recursive: true });
    const theirs = path.join(other, Bun.randomUUIDv7());
    const unknown = path.join(root, f.spaceId, "notes.txt");
    mkdirSync(path.dirname(unknown), { recursive: true });
    for (const x of [theirs, unknown]) { writeFileSync(x, "keep"); utimesSync(x, old, old); }
    await purgeAttachments(db, Date.now());
    expect([existsSync(theirs), existsSync(unknown)]).toEqual([true, true]);
    rmSync(path.join(path.dirname(root), "someone_elses_db"), { recursive: true, force: true });
    rmSync(unknown);
  });
});

