/** Test helper: allocates `n` run numbers from the counter in `home` and prints them (fleet.test.ts, separate processes). */
import { nextRunId } from "../src/fleet";
const [home, n] = [process.argv[2]!, Number(process.argv[3])];
const ids: number[] = [];
for (let i = 0; i < n; i++) ids.push(await nextRunId(home));
console.log(ids.join(" "));
