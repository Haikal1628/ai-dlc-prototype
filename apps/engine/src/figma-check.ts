/**
 * Whether a drawn design keeps to its own variables and styles, and whether it can be read (rancangan-figma.md, point 6).
 * Figma's `get_variable_defs` lists only the variables a frame does use, so a loose colour never shows there. The engine
 * therefore writes one fixed script that only reads; an agent runs it, and unless the log shows this very
 * script, letter for letter, the whole design is refused: another one could have changed it. Facts come from Figma, the sums are done here.
 *
 * What it cannot see is told as "not certain", never as passed: mixed values, gradients and pictures, see-through layers,
 * and text over something drawn behind it that is not its parent. It returns ids and colours only: a layer's name may
 * hold text from the repository, and an agent reads this answer.
 */
import { CONTRAST_NEEDS, contrastRatio, type DesignCheck, type DesignContrast, type DesignSpot } from "@starterkit/shared/aidlc/figma";
import type { ToolCall } from "./figma-log";

/** No backslash in it: the agent has to repeat it exactly inside a JSON text. */
const SCRIPT = `const shown = (list) => list.filter((p) => p.visible !== false);
const hex = (c) => "#" + [c.r, c.g, c.b].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
async function colour(n, list) {
  if (list === undefined) return "none";
  if (list === figma.mixed) return "?";
  const p = shown(list);
  if (!p.length) return "none";
  if (p.length > 1 || p[0].type !== "SOLID" || (p[0].opacity ?? 1) < 1) return "?";
  const id = p[0].boundVariables?.color?.id;
  if (!id) return hex(p[0].color);
  const v = await figma.variables.getVariableByIdAsync(id), c = v ? v.resolveForConsumer(n).value : null;
  return c && (c.a ?? 1) === 1 ? hex(c) : "?";
}
const over = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const paints = (n) => n.type !== "TEXT" && (n.children?.length > 0 || n.fills === figma.mixed || shown(n.fills ?? []).length > 0);
async function isControl(n) {
  if (n.type !== "INSTANCE" && n.type !== "COMPONENT") return false;
  const main = n.type === "INSTANCE" ? await n.getMainComponentAsync() : n;
  return /button|field|input|select|checkbox|switch/i.test([n.name, main?.name, main?.parent?.type === "COMPONENT_SET" ? main.parent.name : ""].join(" "));
}
async function read(id) {
  const root = await figma.getNodeByIdAsync(id);
  if (!root) return { id, nodes: 0 };
  const out = { id, nodes: 0, loose: [], unsure: [], pairs: {} };
  const pair = (n, ...key) => { const k = key.join(" "); (out.pairs[k] ??= [0, n.id])[0]++; };
  async function walk(n, bg, dim, control) {
    if (!n.visible) return;
    out.nodes++;
    for (const [key, style] of [["fills", "fillStyleId"], ["strokes", "strokeStyleId"], ["effects", "effectStyleId"]]) {
      const list = n[key];
      if (list === undefined) continue;
      if (list === figma.mixed) { out.unsure.push(n.id); continue; }
      for (const p of shown(list)) {
        if (key === "effects" ? !p.color : p.type !== "SOLID") { if (key !== "effects") out.unsure.push(n.id); }
        else if (!p.boundVariables?.color && !(typeof n[style] === "string" && n[style])) out.loose.push(n.id);
      }
    }
    dim = dim || n.opacity < 1 || !["NORMAL", "PASS_THROUGH"].includes(n.blendMode);
    const fill = await colour(n, n.fills);
    if (n.type === "TEXT") {
      if (n.textStyleId === figma.mixed) out.unsure.push(n.id);
      else if (!n.textStyleId) out.loose.push(n.id);
      if (n.characters.trim()) pair(n, "text", dim ? "?" : fill, "none", bg);
      return;
    }
    control = control || await isControl(n);
    const line = await colour(n, n.strokes);
    if (control && (fill !== "none" || line !== "none")) { pair(n, "control", dim ? "?" : line, dim ? "?" : fill, bg); control = "done"; }
    const under = fill === "none" ? bg : fill, kids = n.children ?? [];
    for (let i = 0; i < kids.length; i++) {
      const behind = kids.slice(0, i).some((k) => k.visible && paints(k) && over(k.absoluteBoundingBox, kids[i].absoluteBoundingBox));
      await walk(kids[i], behind ? "?" : under, dim, control);
    }
  }
  await walk(root, "?", false, false);
  return { ...out, loose: [out.loose.length, ...out.loose.slice(0, 5)], unsure: [out.unsure.length, ...out.unsure.slice(0, 5)] };
}
const frames = [];
for (const id of IDS) frames.push(await read(id));
return { frames };`;
export const checkScript = (nodes: readonly string[]): string => SCRIPT.replace("of IDS)", `of ${JSON.stringify(nodes)})`);

const PAIR = /^(text|control) (none|\?|#[0-9a-f]{6}) (none|\?|#[0-9a-f]{6}) (\?|#[0-9a-f]{6})$/, NODE = /^[I\d][\d:;]*$/;
const whole = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const spot = (key: string, x: unknown): DesignSpot => {
  const [count, ...nodes] = Array.isArray(x) ? (x as unknown[]) : [];
  if (!whole(count) || nodes.length !== Math.min(count, 5) || !nodes.every((n) => typeof n === "string" && NODE.test(n))) throw new Error("unreadable");
  return { key, count, nodes: nodes as string[] };
};

/** Whether every script in `calls` is the engine's own, also one that Figma refused: it may have run in part. */
export const ownScript = (calls: readonly ToolCall[], frames: ReadonlyMap<string, string>): boolean => {
  const code = checkScript([...frames.values()]);
  return calls.every((c) => c.input.code === code);
};
/** What the engine's own script found (`ownScript` first); `frames` is each picture's key and its frame. Anything unexpected is "not done", never passed. */
export function readCheck(calls: readonly ToolCall[], frames: ReadonlyMap<string, string>): DesignCheck {
  const last = calls.filter((c) => c.done && !c.error).at(-1);
  if (!last) return { done: false, why: "Figma did not run the script." };
  try {
    const read = (JSON.parse(last.text) as { frames: Record<string, unknown>[] }).frames, keys = [...frames.keys()];
    if (read.length !== keys.length) throw new Error("unreadable");
    const loose: DesignSpot[] = [], unsure: DesignSpot[] = [], contrastUnsure: DesignSpot[] = [], low = new Map<string, DesignContrast>();
    let controls = 0;
    read.forEach((f, i) => {
      const key = keys[i]!, foggy: DesignSpot = { key, count: 0, nodes: [] };
      if (f.id !== frames.get(key) || !whole(f.nodes) || !f.nodes) throw new Error("unreadable");
      loose.push(spot(key, f.loose));
      unsure.push(spot(key, f.unsure));
      for (const [name, at] of Object.entries(f.pairs as Record<string, unknown>)) {
        const m = PAIR.exec(name), [count, node] = at as [unknown, unknown];
        if (!m || !whole(count) || typeof node !== "string" || !NODE.test(node)) throw new Error("unreadable");
        const kind = m[1] as "text" | "control", on = m[4]!, mine = [m[2]!, m[3]!].filter((c) => c !== "none"), known = mine.filter((c) => c !== "?");
        if (kind === "control") controls += count;
        // A button or field stands out by its edge or its fill, whichever is clearer.
        const ratio = on === "?" || !known.length ? 0 : Math.max(...known.map((c) => contrastRatio(c, on)));
        if (ratio >= CONTRAST_NEEDS[kind]) continue;
        if (on === "?" || !mine.length || known.length < mine.length) {
          foggy.count += count;
          if (foggy.nodes.length < 5) foggy.nodes.push(node);
          continue;
        }
        const row = low.get(name) ?? { kind, colours: known, on, ratio: Math.floor(ratio * 100) / 100, needs: CONTRAST_NEEDS[kind], places: [] };
        row.places.push({ key, count, nodes: [node] });
        low.set(name, row);
      }
      contrastUnsure.push(foggy);
    });
    const some = (l: DesignSpot[]) => l.filter((x) => x.count);
    return { done: true, loose: some(loose), unsure: some(unsure), contrast: [...low.values()], contrastUnsure: some(contrastUnsure), controls };
  } catch {
    return { done: false, why: "Figma's answer to the check could not be read." };
  }
}
