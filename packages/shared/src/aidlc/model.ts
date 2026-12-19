/**
 * The model every AI-DLC agent runs on (PRD 0.89, §10 point 3; Alvien, 19 Dec 2026: one default for every role, no
 * per-agent setting for now). The full id, not an alias, so the model is pinned. The live worker passes it to the agents;
 * the engine's own CLI default is Haikal's to point here.
 */
export const AGENT_MODEL = "claude-opus-5-5";
