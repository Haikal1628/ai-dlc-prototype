import { afterAll } from "bun:test";
import { cleanup } from "./helpers";

/**
 * Preloaded (bunfig.toml): after every test file has run, remove the scratch folders the tests made. Deleting dozens of git
 * repositories takes Windows more than the default 5 s hook limit (21 Dec 2026: the full suite failed on this hook alone).
 */
afterAll(cleanup, { timeout: 60_000 });
