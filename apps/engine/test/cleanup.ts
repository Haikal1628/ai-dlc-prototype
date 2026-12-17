import { afterAll } from "bun:test";
import { cleanup } from "./helpers";

/** Preloaded (bunfig.toml): after every test file has run, remove the scratch folders the tests made. */
afterAll(cleanup);
