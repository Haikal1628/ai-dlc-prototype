import type { SQL } from "bun";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sql";
import type { Tx } from "./db";

/** PostgreSQL advisory lock keys (bigint), one per critical section, all here so no two sections share a key by accident. */
export const LOCKS = {
  /** db/migrate.ts: one migration runner at a time per database (session lock). */
  migrations: 7_340_211_001n,
  /** Permission catalog writes (POST /v1/permissions). */
  catalog: 50_001n,
  /** Changes that can lower the number of active Superadmins. */
  superadmin: 50_002n,
  /** The clean-up job: one instance at a time across API processes. */
  janitor: 50_003n,
  /** Changes that can lower the number of space_admin members of a space. */
  spaceAdmins: 50_004n,
  /** Adding monthly partitions to a space-owned table (kernel/partitions.ts): two callers never create one month at once. */
  partitions: 50_005n,
  /** Initial report volume provisioning is serialized once per database. */
  reportStorage: 50_006n,
} as const;

export type LockName = keyof typeof LOCKS;

/** Two-key advisory locks: a kind (int) and a hashed key. Two keys that hash alike wait on each other, never run together wrongly. */
const LOCK_KINDS = {
  connectorToken: 4, aidlcRun: 5,
  /** AI-DLC (Q1): one step at a time per project (its working copy and its turn), two agent steps and one CI across all. */
  aidlcProject: 6, aidlcAgent: 7, aidlcCi: 8,
  /** AI-DLC attached files (F-A7): one person's uploads count their 20 waiting files one at a time. */
  aidlcAttachments: 9,
  /** AI-DLC: a project's production, changed by a release or a rollback, or looked at and started again by the worker. */
  aidlcProduction: 10,
  /** AI-DLC: one design at a time per project, held for the whole drawing (it writes the project's one Figma file). */
  aidlcDesign: 11,
  /** AI-DLC: a security check, held while it runs, so whoever takes it knows a check still running was left by a dead worker. */
  aidlcSecurity: 12,
} as const;

/**
 * Runs `fn` while this process holds the session lock (`kind`, `key`) on a connection of its own; `{ held: false }`
 * without running it when another session holds it. A session lock, not a transaction's: `fn` may run for minutes (an
 * AI-DLC step), longer than a transaction may idle. The lock is released after `fn`, and with the connection if it breaks.
 */
export async function trySessionLock<T>(client: SQL, kind: keyof typeof LOCK_KINDS, key: string, fn: () => Promise<T>): Promise<{ held: true; value: T } | { held: false }> {
  const conn = await client.reserve();
  try {
    const on = drizzle({ client: conn });
    const [lock] = await on.execute<{ ok: boolean }>(sql`select pg_try_advisory_lock(${LOCK_KINDS[kind]}::int, hashtext(${key})) as ok`);
    if (!lock?.ok) return { held: false };
    try {
      return { held: true, value: await fn() };
    } finally {
      // A failed unlock (a broken connection drops the lock anyway) must not hide an error from fn.
      await on.execute(sql`select pg_advisory_unlock(${LOCK_KINDS[kind]}::int, hashtext(${key}))`).catch(() => {});
    }
  } finally {
    conn.release();
  }
}

/** Takes the token lock of a connector's environment (`key` = "<connector id>:<environment>") until `tx` ends: held only while the cached token is read or a request for one is claimed, never while the provider is asked. */
export async function connectorTokenLock(tx: Tx, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KINDS.connectorToken}::int, hashtext(${key}))`);
}

/** Takes one person's attachment lock (`key` = their user id) until `tx` ends, so two uploads never pass the count together. */
export async function attachmentLock(tx: Tx, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KINDS.aidlcAttachments}::int, hashtext(${key}))`);
}

/** Takes lock `name` until `tx` commits or rolls back; a second taker waits. */
export async function xactLock(tx: Tx, name: LockName): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${LOCKS[name]})`);
}
