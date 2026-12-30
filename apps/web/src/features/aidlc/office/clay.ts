import type { Kit } from "./outside";

/**
 * The look of the office's own things (decided 31 Dec 2026): soft clay, like the people in it.
 * The same kit with rounder edges and matte colours; a glass keeps its shine, since that is what says it is glass.
 */
export function clay(k: Kit): Kit {
  const M: Kit["M"] = (c, o = {}) => k.M(c, o.transparent ? o : { ...o, roughness: Math.max(0.78, o.roughness ?? 0), metalness: 0 });
  return { ...k, M, rb: (w, h, d, r = 0.05) => k.rb(w, h, d, soft(w, h, d, r)) };
}
/** Twice as round as drawn, at most a hand wide and what its thinnest side can carry. */
const soft = (w: number, h: number, d: number, r: number) => +Math.max(r, Math.min(r * 2.4, 0.12, 0.42 * Math.min(w, h, d))).toFixed(4);

/** A plump cup's outline from the bottom's middle over its thick lip into the inside, for a lathe: [out, up]. */
export const CUP: readonly (readonly [number, number])[] = [
  [0, 0], [0.042, 0], [0.054, 0.006], [0.062, 0.02], [0.066, 0.06], [0.067, 0.11], [0.064, 0.122], [0.057, 0.122], [0.053, 0.112], [0.052, 0.09], [0, 0.088],
];
/** A round flowerpot's, one high. */
export const POT: readonly (readonly [number, number])[] = [
  [0, 0], [0.3, 0], [0.37, 0.05], [0.42, 0.3], [0.45, 0.78], [0.5, 0.82], [0.52, 0.9], [0.5, 0.98], [0.44, 1], [0.4, 0.95], [0.39, 0.86], [0, 0.84],
];
