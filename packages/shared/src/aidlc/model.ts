/**
 * The model every AI-DLC agent runs on (PRD 0.89, §10 point 3; Alvien, 19 Dec 2026: one default for every role, no
 * per-agent setting for now). The full id, not an alias, so the model is pinned. The live worker passes it to the agents;
 * the engine's own CLI default is Haikal's to point here.
 */
export const AGENT_MODEL = "claude-opus-5-5";

/** A model id as a person reads it ("claude-opus-5-5" is "Opus 5.5"); an id of another shape stays as it is. */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(id);
  return m ? `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}.${m[3]}` : id;
}
